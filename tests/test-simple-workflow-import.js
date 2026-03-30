const fs = require('fs');

// Simple test workflow
const simpleWorkflow = {
  "name": "Simple Test Workflow",
  "nodes": [
    {
      "parameters": {
        "httpMethod": "POST",
        "path": "simple-test",
        "responseMode": "responseNode",
        "options": {}
      },
      "id": "webhook-node",
      "name": "Simple Webhook",
      "type": "n8n-nodes-base.webhook",
      "typeVersion": 2,
      "position": [240, 300],
      "webhookId": "simple-test"
    },
    {
      "parameters": {
        "jsCode": "console.log('=== SIMPLE TEST EXECUTED ===');\nconsole.log('Input:', JSON.stringify($input.first().json, null, 2));\n\nreturn [{\n  json: {\n    success: true,\n    message: 'Simple test working!',\n    timestamp: new Date().toISOString(),\n    received: $input.first().json\n  }\n}];"
      },
      "id": "code-node",
      "name": "Log Input",
      "type": "n8n-nodes-base.code",
      "typeVersion": 2,
      "position": [460, 300]
    },
    {
      "parameters": {
        "respondWith": "json",
        "responseBody": "={{ $json }}"
      },
      "id": "response-node",
      "name": "Respond",
      "type": "n8n-nodes-base.respondToWebhook",
      "typeVersion": 1,
      "position": [680, 300]
    }
  ],
  "connections": {
    "Simple Webhook": {
      "main": [
        [
          {
            "node": "Log Input",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Log Input": {
      "main": [
        [
          {
            "node": "Respond",
            "type": "main",
            "index": 0
          }
        ]
      ]
    }
  },
  "active": true,
  "settings": {},
  "versionId": "1"
};

async function importWorkflow() {
  try {
    const n8nUrl = process.env.N8N_URL || 'http://localhost:5678';
    const n8nUser = process.env.N8N_BASIC_AUTH_USER || 'admin';
    const n8nPass = process.env.N8N_BASIC_AUTH_PASSWORD;
    if (!n8nPass) {
      console.error('❌ Set N8N_BASIC_AUTH_PASSWORD in .env');
      return;
    }
    const authHeader = 'Basic ' + Buffer.from(`${n8nUser}:${n8nPass}`).toString('base64');

    const response = await fetch(`${n8nUrl}/api/v1/workflows`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': authHeader
      },
      body: JSON.stringify(simpleWorkflow)
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Import failed:', response.status, errorText);
      return;
    }

    const result = await response.json();
    console.log('✅ Workflow imported successfully:', result.id);

    // Activate the workflow
    const activateResponse = await fetch(`${n8nUrl}/api/v1/workflows/${result.id}/activate`, {
      method: 'POST',
      headers: {
        'Authorization': authHeader
      }
    });

    if (activateResponse.ok) {
      console.log('✅ Workflow activated successfully');
    } else {
      console.error('❌ Failed to activate workflow:', activateResponse.status);
    }

  } catch (error) {
    console.error('❌ Error importing workflow:', error.message);
  }
}

importWorkflow(); 