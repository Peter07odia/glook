#!/bin/bash

# OAuth BFF Deployment Script
# This script handles the complete deployment of the OAuth BFF Edge Function to Supabase

set -e  # Exit on any error

echo "🚀 OAuth BFF Deployment Script"
echo "================================"

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check prerequisites
check_prerequisites() {
    print_status "Checking prerequisites..."

    # Check if Supabase CLI is installed
    if ! command -v supabase &> /dev/null; then
        print_error "Supabase CLI is not installed. Install it with:"
        echo "npm install -g supabase"
        exit 1
    fi

    print_success "Supabase CLI is installed ($(supabase --version))"

    # Check if Docker is running
    if ! docker info &> /dev/null; then
        print_error "Docker is not running. Please start Docker Desktop and try again."
        print_warning "Docker is required for Edge Function deployment."
        exit 1
    fi

    print_success "Docker is running"

    # Check if logged into Supabase
    if ! supabase projects list &> /dev/null; then
        print_error "Not logged into Supabase. Please run:"
        echo "supabase login"
        exit 1
    fi

    print_success "Logged into Supabase"
}

# Check environment variables
check_environment() {
    print_status "Checking environment variables..."

    required_vars=(
        "EXPO_PUBLIC_SUPABASE_URL"
        "EXPO_PUBLIC_SUPABASE_ANON_KEY"
    )

    missing_vars=()

    for var in "${required_vars[@]}"; do
        if [ -z "${!var}" ]; then
            missing_vars+=("$var")
        fi
    done

    if [ ${#missing_vars[@]} -ne 0 ]; then
        print_error "Missing required environment variables:"
        for var in "${missing_vars[@]}"; do
            echo "  - $var"
        done
        print_warning "Please ensure .env file is properly configured"
        exit 1
    fi

    print_success "Environment variables are configured"
}

# Link to Supabase project if not already linked
link_project() {
    print_status "Checking project link..."

    # Extract project ID from Supabase URL
    project_id=$(echo "$EXPO_PUBLIC_SUPABASE_URL" | grep -o 'https://[^.]*' | sed 's/https:\/\///')

    if [ -z "$project_id" ]; then
        print_error "Could not extract project ID from SUPABASE_URL"
        exit 1
    fi

    print_status "Linking to project: $project_id"

    # Try to link the project
    if supabase link --project-ref "$project_id" 2>/dev/null; then
        print_success "Project linked successfully"
    else
        print_warning "Project linking failed - it may already be linked"
    fi
}

# Deploy Edge Function
deploy_function() {
    print_status "Deploying OAuth BFF Edge Function..."

    # Deploy the function
    if supabase functions deploy oauth-bff; then
        print_success "Edge Function deployed successfully!"
    else
        print_error "Edge Function deployment failed"
        exit 1
    fi
}

# Configure Edge Function secrets
configure_secrets() {
    print_status "Configuring Edge Function secrets..."

    # Check if we have the Google OAuth secrets in environment
    if [ -n "$GOOGLE_CLIENT_ID" ] && [ -n "$GOOGLE_CLIENT_SECRET" ]; then
        print_status "Setting Google OAuth secrets..."

        if supabase secrets set GOOGLE_CLIENT_ID="$GOOGLE_CLIENT_ID" && \
           supabase secrets set GOOGLE_CLIENT_SECRET="$GOOGLE_CLIENT_SECRET"; then
            print_success "Google OAuth secrets configured"
        else
            print_warning "Failed to set Google OAuth secrets"
        fi
    else
        print_warning "Google OAuth credentials not found in environment"
        print_warning "You'll need to set these manually:"
        echo "  supabase secrets set GOOGLE_CLIENT_ID=your_google_client_id"
        echo "  supabase secrets set GOOGLE_CLIENT_SECRET=your_google_client_secret"
    fi

    # Set JWT secret if available
    if [ -n "$JWT_SECRET_KEY" ]; then
        print_status "Setting JWT secret..."

        if supabase secrets set JWT_SECRET_KEY="$JWT_SECRET_KEY"; then
            print_success "JWT secret configured"
        else
            print_warning "Failed to set JWT secret"
        fi
    else
        print_warning "JWT_SECRET_KEY not found. You'll need to set it manually:"
        echo "  supabase secrets set JWT_SECRET_KEY=your_jwt_secret"
    fi
}

# Test the deployed function
test_deployment() {
    print_status "Testing deployed function..."

    # Extract the function URL
    function_url="${EXPO_PUBLIC_SUPABASE_URL}/functions/v1/oauth-bff"

    print_status "Testing function endpoint: $function_url"

    # Test the function with a simple GET request
    response_code=$(curl -s -o /dev/null -w "%{http_code}" "$function_url")

    if [ "$response_code" -ne 404 ]; then
        print_success "Function is accessible (HTTP $response_code)"
    else
        print_error "Function returned 404 - deployment may have failed"
        exit 1
    fi

    # Test the initiate endpoint
    print_status "Testing OAuth initiate endpoint..."

    initiate_response=$(curl -s -X POST \
        -H "Content-Type: application/json" \
        -H "Authorization: Bearer $EXPO_PUBLIC_SUPABASE_ANON_KEY" \
        -d '{"provider":"google","platform":"ios","deviceId":"test"}' \
        "$function_url/initiate" \
        -w "%{http_code}")

    # Extract HTTP status code from response
    status_code=$(echo "$initiate_response" | tail -c 4)

    if [ "$status_code" -eq 200 ] || [ "$status_code" -eq 201 ]; then
        print_success "OAuth initiate endpoint is working!"
    else
        print_warning "OAuth initiate endpoint returned status: $status_code"
        print_warning "This may be due to missing OAuth credentials"
    fi
}

# Display post-deployment instructions
show_next_steps() {
    echo ""
    echo "🎉 Deployment Complete!"
    echo "======================"
    echo ""
    echo "Next steps:"
    echo "1. Configure OAuth providers (Google, Apple) in their respective consoles"
    echo "2. Set OAuth secrets in Supabase:"
    echo "   supabase secrets set GOOGLE_CLIENT_ID=your_google_client_id"
    echo "   supabase secrets set GOOGLE_CLIENT_SECRET=your_google_client_secret"
    echo "3. Test the OAuth flow using the test component in the app"
    echo "4. Update your .env file with the correct OAuth BFF URL:"
    echo "   EXPO_PUBLIC_OAUTH_BFF_URL=${EXPO_PUBLIC_SUPABASE_URL}/functions/v1/oauth-bff"
    echo ""
    echo "🔗 Function URL: ${EXPO_PUBLIC_SUPABASE_URL}/functions/v1/oauth-bff"
    echo ""
    echo "📖 For detailed configuration instructions, see:"
    echo "   ./OAUTH_DEPLOYMENT_GUIDE.md"
}

# Main execution
main() {
    # Load environment variables if .env exists
    if [ -f .env ]; then
        print_status "Loading environment variables from .env"
        export $(grep -v '^#' .env | xargs)
    fi

    check_prerequisites
    check_environment
    link_project
    deploy_function
    configure_secrets
    test_deployment
    show_next_steps
}

# Handle script interruption
trap 'print_error "Deployment interrupted"; exit 1' INT TERM

# Run main function
main "$@"