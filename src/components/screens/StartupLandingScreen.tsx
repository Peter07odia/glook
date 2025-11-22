import React, { useRef, useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Dimensions,
  Animated,
  TouchableOpacity,
  Image,
  TextInput,
  Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';

const { width, height } = Dimensions.get('window');

interface ServicePackage {
  id: string;
  title: string;
  description: string;
  services: string[];
  image: any;
  color: string;
}

interface ImpactMetric {
  value: string;
  description: string;
  icon: string;
}

interface ProcessStep {
  number: string;
  title: string;
  description: string;
}

const StartupLandingScreen: React.FC = () => {
  const scrollY = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [formData, setFormData] = useState({
    name: '',
    company: '',
    email: '',
    phone: '',
    budget: '',
    projectDescription: '',
  });

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 1000,
      useNativeDriver: true,
    }).start();
  }, []);

  const impactMetrics: ImpactMetric[] = [
    {
      value: '127m+',
      description: 'Funding raised by our\nstartup clients',
      icon: 'trending-up',
    },
    {
      value: '3.2x',
      description: 'Higher valuation achieved with our\nstrategic branding',
      icon: 'bar-chart',
    },
    {
      value: '89%',
      description: 'Of investors say design quality\ninfluences their funding decisions',
      icon: 'people',
    },
  ];

  const servicePackages: ServicePackage[] = [
    {
      id: 'web-design',
      title: 'AI Fashion Discovery',
      description: 'We craft intelligent fashion discovery experiences that combine AI recommendations with seamless functionality, helping your fashion startup stand out and succeed.',
      services: [
        'AI-Powered Recommendations',
        'Virtual Try-On Integration',
        'Smart Search & Filters',
        'Mobile-First Design',
        'Real-time Fashion Trends',
        'Social Shopping Features',
      ],
      image: require('../../../assets/virtual-try-on-demo/model-1.png'),
      color: '#7928CA',
    },
    {
      id: 'branding',
      title: 'Fashion Brand Identity',
      description: 'We craft unique fashion brand identities that reflect your startup\'s vision, creating a powerful connection with fashion-conscious audiences and setting you apart in the market.',
      services: [
        'Fashion Logo Design',
        'Brand Style Guidelines',
        'Visual Identity System',
        'Fashion Photography Direction',
        'Social Media Templates',
        'Investor Pitch Decks',
      ],
      image: require('../../../assets/styles/casual-attire-female.png'),
      color: '#FF0080',
    },
    {
      id: 'content',
      title: 'Fashion Content Creation',
      description: 'In the fast-paced fashion world, we craft content that stops the scroll, sparks style curiosity, and drives purchase decisions.',
      services: [
        'Fashion Photography',
        'Style Guide Content',
        'Fashion Show Reels',
        'Influencer Collaborations',
        'Trend Forecast Content',
        'AR Fashion Filters',
      ],
      image: require('../../../assets/styles/glamorous-style-female.png'),
      color: '#00D4AA',
    },
    {
      id: 'development',
      title: 'Fashion Tech Platform',
      description: 'From fashion MVP to Series A platform, we build the technical foundation that grows with your fashion startup.',
      services: [
        'React Native Apps',
        'AI/ML Integration',
        'Fashion APIs',
        'E-commerce Platforms',
        'Analytics Dashboards',
        'Cloud Infrastructure',
      ],
      image: require('../../../assets/styles/professional-style-female.png'),
      color: '#6366F1',
    },
  ];

  const processSteps: ProcessStep[] = [
    {
      number: '01',
      title: 'Vision',
      description: 'We start by understanding your fashion vision, target audience, and market positioning. Together, we align on how our services can elevate your fashion startup.',
    },
    {
      number: '02',
      title: 'Solutions',
      description: 'We craft cohesive fashion-tech solutions designed to grow with your startup, ensuring every element aligns with your brand and business goals.',
    },
    {
      number: '03',
      title: 'Refinement',
      description: 'We collaborate closely during the review process, incorporating your feedback until your fashion platform looks and feels perfect.',
    },
    {
      number: '04',
      title: 'Launch',
      description: 'With polished deliverables, we equip you with everything needed to launch your fashion startup and scale successfully.',
    },
  ];

  const serviceOptions = [
    'AI Fashion Discovery',
    'Virtual Try-On',
    'Fashion Branding',
    'Mobile App Development',
    'Fashion Photography',
    'Social Commerce',
    'Fashion Analytics',
    'Fashion Tech Consulting',
  ];

  const handleServiceToggle = (service: string) => {
    setSelectedServices(prev => 
      prev.includes(service) 
        ? prev.filter(s => s !== service)
        : [...prev, service]
    );
  };

  const handleSubmit = () => {
    if (!formData.name || !formData.email) {
      Alert.alert('Error', 'Please fill in required fields (Name and Email)');
      return;
    }
    
    Alert.alert('Success', 'Thank you for your interest! We\'ll contact you soon to discuss your fashion startup vision.');
    
    // Reset form
    setFormData({
      name: '',
      company: '',
      email: '',
      phone: '',
      budget: '',
      projectDescription: '',
    });
    setSelectedServices([]);
  };

  const renderHeroSection = () => (
    <View style={styles.heroContainer}>
      <LinearGradient
        colors={['#7928CA', '#FF0080']}
        style={styles.heroGradient}
      >
        <Animated.View style={[styles.heroContent, { opacity: fadeAnim }]}>
          <Text style={styles.heroTitle}>
            Supercharge Your Fashion Startup with AI and Design
          </Text>
          <Text style={styles.heroSubtitle}>
            Tailored Solutions to help fashion startups{'\n'}stand out and grow
          </Text>
          
          <TouchableOpacity style={styles.ctaButton}>
            <Text style={styles.ctaButtonText}>Get Started</Text>
            <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </Animated.View>
        
        <TouchableOpacity style={styles.scrollIndicator}>
          <Animated.View
            style={[
              styles.scrollDot,
              {
                transform: [{
                  translateY: scrollY.interpolate({
                    inputRange: [0, 100],
                    outputRange: [0, 10],
                    extrapolate: 'clamp',
                  }),
                }],
              },
            ]}
          />
          <Ionicons name="chevron-down" size={24} color="#FFFFFF" />
        </TouchableOpacity>
      </LinearGradient>
    </View>
  );

  const renderImpactSection = () => (
    <View style={styles.impactSection}>
      <View style={styles.sectionHeader}>
        <View style={styles.dotIndicator} />
        <Text style={styles.sectionTag}>Why Fashion Startups Need Colors of Life</Text>
      </View>
      
      <Text style={styles.sectionTitle}>
        The Impact of our AI and Design on Fashion Startup Success
      </Text>
      
      <View style={styles.metricsContainer}>
        {impactMetrics.map((metric, index) => (
          <Animated.View
            key={index}
            style={[
              styles.metricCard,
              {
                transform: [{
                  translateY: scrollY.interpolate({
                    inputRange: [200, 400],
                    outputRange: [50, 0],
                    extrapolate: 'clamp',
                  }),
                }],
                opacity: scrollY.interpolate({
                  inputRange: [200, 400],
                  outputRange: [0, 1],
                  extrapolate: 'clamp',
                }),
              },
            ]}
          >
            <View style={styles.metricIcon}>
              <Ionicons name={metric.icon as any} size={32} color="#7928CA" />
            </View>
            <Text style={styles.metricValue}>{metric.value}</Text>
            <Text style={styles.metricDescription}>{metric.description}</Text>
          </Animated.View>
        ))}
      </View>
    </View>
  );

  const renderServicePackages = () => (
    <View style={styles.servicesSection}>
      <View style={styles.sectionHeader}>
        <View style={styles.dotIndicator} />
        <Text style={styles.sectionTag}>Our Fashion Startup Packages</Text>
      </View>
      
      <Text style={styles.sectionTitle}>
        Empower your fashion startup with AI-driven design and technology that attract investors and drive growth.
      </Text>
      
      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.packagesContainer}
      >
        {servicePackages.map((pkg, index) => (
          <View key={pkg.id} style={styles.packageCard}>
            <View style={styles.packageImageContainer}>
              <Image source={pkg.image} style={styles.packageImage} />
              <LinearGradient
                colors={[pkg.color + '20', pkg.color + '60']}
                style={styles.packageOverlay}
              />
            </View>
            
            <View style={styles.packageContent}>
              <Text style={[styles.packageTitle, { color: pkg.color }]}>
                {pkg.title}
              </Text>
              <Text style={styles.packageDescription}>
                {pkg.description}
              </Text>
              
              <View style={styles.servicesList}>
                <Text style={styles.servicesTitle}>Services:</Text>
                {pkg.services.map((service, idx) => (
                  <Text key={idx} style={styles.serviceItem}>
                    • {service}
                  </Text>
                ))}
              </View>
              
              <TouchableOpacity style={[styles.packageButton, { backgroundColor: pkg.color }]}>
                <Text style={styles.packageButtonText}>Learn More</Text>
                <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );

  const renderProcessSection = () => (
    <View style={styles.processSection}>
      <View style={styles.sectionHeader}>
        <View style={styles.dotIndicator} />
        <Text style={styles.sectionTag}>How it works</Text>
      </View>
      
      <Text style={styles.sectionTitle}>
        Our Simple 4-Step Fashion Startup Process
      </Text>
      
      <View style={styles.processGrid}>
        {processSteps.map((step, index) => (
          <View key={index} style={styles.processCard}>
            <Text style={styles.processNumber}>{step.number}</Text>
            <Text style={styles.processTitle}>{step.title}</Text>
            <Text style={styles.processDescription}>{step.description}</Text>
          </View>
        ))}
      </View>
    </View>
  );

  const renderComparisonSection = () => (
    <View style={styles.comparisonSection}>
      <View style={styles.sectionHeader}>
        <View style={styles.dotIndicator} />
        <Text style={styles.sectionTag}>Comparison</Text>
      </View>
      
      <Text style={styles.sectionTitle}>
        What makes us different from others
      </Text>
      
      <View style={styles.comparisonContainer}>
        <View style={styles.comparisonCard}>
          <Text style={styles.comparisonCardTitle}>Other Fashion Agencies</Text>
          <Text style={styles.comparisonCardSubtitle}>
            Other agencies often provide generic solutions with higher costs and limited fashion expertise.
          </Text>
          
          <View style={styles.comparisonList}>
            <Text style={styles.comparisonItem}>❌ Generic, one-size-fits-all</Text>
            <Text style={styles.comparisonItem}>❌ Limited fashion industry knowledge</Text>
            <Text style={styles.comparisonItem}>❌ No AI/ML integration</Text>
            <Text style={styles.comparisonItem}>❌ High costs, hidden fees</Text>
            <Text style={styles.comparisonItem}>❌ Slow response times</Text>
          </View>
        </View>
        
        <View style={[styles.comparisonCard, styles.comparisonCardRight]}>
          <Text style={styles.comparisonCardTitle}>Colors of Life</Text>
          <Text style={styles.comparisonCardSubtitle}>
            We strike the perfect balance between fashion expertise, AI technology, and transparent pricing.
          </Text>
          
          <View style={styles.comparisonList}>
            <Text style={styles.comparisonItemPositive}>✅ Fashion-focused solutions</Text>
            <Text style={styles.comparisonItemPositive}>✅ AI/ML fashion technology</Text>
            <Text style={styles.comparisonItemPositive}>✅ Industry expertise</Text>
            <Text style={styles.comparisonItemPositive}>✅ Transparent, fair pricing</Text>
            <Text style={styles.comparisonItemPositive}>✅ Dedicated fashion team</Text>
          </View>
          
          <TouchableOpacity style={styles.comparisonCta}>
            <Text style={styles.comparisonCtaText}>Let's Talk</Text>
            <Ionicons name="call" size={16} color="#7928CA" />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );

  const renderContactForm = () => (
    <View style={styles.contactSection}>
      <View style={styles.sectionHeader}>
        <View style={styles.dotIndicator} />
        <Text style={styles.sectionTag}>Ready to start your fashion journey?</Text>
      </View>
      
      <Text style={styles.sectionTitle}>
        Contact us
      </Text>
      
      <Text style={styles.contactSubtitle}>
        Let's make an impact in fashion together
      </Text>
      
      <View style={styles.formContainer}>
        <View style={styles.formRow}>
          <TextInput
            style={styles.formInput}
            placeholder="Name *"
            value={formData.name}
            onChangeText={(text) => setFormData({ ...formData, name: text })}
            placeholderTextColor="#6B7280"
          />
          <TextInput
            style={styles.formInput}
            placeholder="Company"
            value={formData.company}
            onChangeText={(text) => setFormData({ ...formData, company: text })}
            placeholderTextColor="#6B7280"
          />
        </View>
        
        <View style={styles.formRow}>
          <TextInput
            style={styles.formInput}
            placeholder="Email *"
            value={formData.email}
            onChangeText={(text) => setFormData({ ...formData, email: text })}
            keyboardType="email-address"
            placeholderTextColor="#6B7280"
          />
          <TextInput
            style={styles.formInput}
            placeholder="Phone"
            value={formData.phone}
            onChangeText={(text) => setFormData({ ...formData, phone: text })}
            keyboardType="phone-pad"
            placeholderTextColor="#6B7280"
          />
        </View>
        
        <Text style={styles.formLabel}>I'm interested in...</Text>
        <View style={styles.servicesGrid}>
          {serviceOptions.map((service) => (
            <TouchableOpacity
              key={service}
              style={[
                styles.serviceChip,
                selectedServices.includes(service) && styles.serviceChipSelected,
              ]}
              onPress={() => handleServiceToggle(service)}
            >
              <Text
                style={[
                  styles.serviceChipText,
                  selectedServices.includes(service) && styles.serviceChipTextSelected,
                ]}
              >
                {service}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        
        <Text style={styles.formLabel}>Project Budget (USD)</Text>
        <View style={styles.budgetOptions}>
          {['< $10k', '$10k - $50k', '> $50k'].map((budget) => (
            <TouchableOpacity
              key={budget}
              style={[
                styles.budgetOption,
                formData.budget === budget && styles.budgetOptionSelected,
              ]}
              onPress={() => setFormData({ ...formData, budget })}
            >
              <Text
                style={[
                  styles.budgetOptionText,
                  formData.budget === budget && styles.budgetOptionTextSelected,
                ]}
              >
                {budget}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        
        <TextInput
          style={styles.formTextArea}
          placeholder="Tell us about your fashion startup vision..."
          value={formData.projectDescription}
          onChangeText={(text) => setFormData({ ...formData, projectDescription: text })}
          multiline
          numberOfLines={4}
          placeholderTextColor="#6B7280"
        />
        
        <TouchableOpacity style={styles.submitButton} onPress={handleSubmit}>
          <Text style={styles.submitButtonText}>Start Your Fashion Journey</Text>
          <Ionicons name="rocket" size={20} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <ScrollView
      style={styles.container}
      showsVerticalScrollIndicator={false}
      onScroll={Animated.event(
        [{ nativeEvent: { contentOffset: { y: scrollY } } }],
        { useNativeDriver: false }
      )}
      scrollEventThrottle={16}
    >
      {renderHeroSection()}
      {renderImpactSection()}
      {renderServicePackages()}
      {renderProcessSection()}
      {renderComparisonSection()}
      {renderContactForm()}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  
  // Hero Section
  heroContainer: {
    height: height,
  },
  heroGradient: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  heroContent: {
    alignItems: 'center',
    marginBottom: 60,
  },
  heroTitle: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 16,
    lineHeight: 38,
  },
  heroSubtitle: {
    fontSize: 18,
    color: '#FFFFFF',
    textAlign: 'center',
    opacity: 0.9,
    marginBottom: 32,
    lineHeight: 24,
  },
  ctaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  ctaButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    marginRight: 8,
  },
  scrollIndicator: {
    position: 'absolute',
    bottom: 40,
    alignItems: 'center',
  },
  scrollDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
    marginBottom: 8,
  },
  
  // Section Headers
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  dotIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#7928CA',
    marginRight: 12,
  },
  sectionTag: {
    fontSize: 14,
    color: '#6B7280',
    fontWeight: '500',
  },
  sectionTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1C1C1E',
    marginBottom: 32,
    lineHeight: 34,
  },
  
  // Impact Section
  impactSection: {
    paddingHorizontal: 24,
    paddingVertical: 80,
  },
  metricsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  metricCard: {
    flex: 1,
    alignItems: 'center',
    marginHorizontal: 8,
    padding: 20,
    backgroundColor: '#F8F9FA',
    borderRadius: 16,
  },
  metricIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#F5F0FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  metricValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1C1C1E',
    marginBottom: 8,
  },
  metricDescription: {
    fontSize: 12,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 16,
  },
  
  // Services Section
  servicesSection: {
    paddingVertical: 80,
    paddingLeft: 24,
  },
  packagesContainer: {
    paddingRight: 24,
  },
  packageCard: {
    width: width - 80,
    marginRight: 20,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 10,
  },
  packageImageContainer: {
    height: 200,
    position: 'relative',
  },
  packageImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  packageOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  packageContent: {
    padding: 24,
  },
  packageTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  packageDescription: {
    fontSize: 16,
    color: '#6B7280',
    lineHeight: 22,
    marginBottom: 20,
  },
  servicesList: {
    marginBottom: 24,
  },
  servicesTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1C1C1E',
    marginBottom: 8,
  },
  serviceItem: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 4,
  },
  packageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 8,
  },
  packageButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    marginRight: 8,
  },
  
  // Process Section
  processSection: {
    paddingHorizontal: 24,
    paddingVertical: 80,
    backgroundColor: '#F8F9FA',
  },
  processGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  processCard: {
    width: (width - 72) / 2,
    padding: 20,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 5,
  },
  processNumber: {
    fontSize: 14,
    color: '#7928CA',
    fontWeight: '600',
    marginBottom: 8,
  },
  processTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1C1C1E',
    marginBottom: 12,
  },
  processDescription: {
    fontSize: 14,
    color: '#6B7280',
    lineHeight: 18,
  },
  
  // Comparison Section
  comparisonSection: {
    paddingHorizontal: 24,
    paddingVertical: 80,
  },
  comparisonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  comparisonCard: {
    flex: 1,
    padding: 24,
    backgroundColor: '#1C1C1E',
    borderRadius: 16,
    marginHorizontal: 8,
  },
  comparisonCardRight: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#F0F0F0',
  },
  comparisonCardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginBottom: 12,
  },
  comparisonCardSubtitle: {
    fontSize: 14,
    color: '#9CA3AF',
    marginBottom: 20,
    lineHeight: 18,
  },
  comparisonList: {
    marginBottom: 20,
  },
  comparisonItem: {
    fontSize: 14,
    color: '#9CA3AF',
    marginBottom: 8,
  },
  comparisonItemPositive: {
    fontSize: 14,
    color: '#1C1C1E',
    marginBottom: 8,
  },
  comparisonCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F5F0FF',
    paddingVertical: 12,
    borderRadius: 8,
  },
  comparisonCtaText: {
    color: '#7928CA',
    fontSize: 16,
    fontWeight: '600',
    marginRight: 8,
  },
  
  // Contact Section
  contactSection: {
    paddingHorizontal: 24,
    paddingVertical: 80,
    backgroundColor: '#F8F9FA',
  },
  contactSubtitle: {
    fontSize: 18,
    color: '#6B7280',
    marginBottom: 40,
  },
  formContainer: {
    backgroundColor: '#FFFFFF',
    padding: 24,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 5,
  },
  formRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  formInput: {
    flex: 1,
    height: 48,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 16,
    fontSize: 16,
    marginHorizontal: 4,
  },
  formLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1C1C1E',
    marginBottom: 12,
    marginTop: 8,
  },
  servicesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 24,
  },
  serviceChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginRight: 8,
    marginBottom: 8,
  },
  serviceChipSelected: {
    backgroundColor: '#7928CA',
    borderColor: '#7928CA',
  },
  serviceChipText: {
    fontSize: 14,
    color: '#6B7280',
  },
  serviceChipTextSelected: {
    color: '#FFFFFF',
  },
  budgetOptions: {
    flexDirection: 'row',
    marginBottom: 24,
  },
  budgetOption: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    marginHorizontal: 4,
  },
  budgetOptionSelected: {
    backgroundColor: '#7928CA',
    borderColor: '#7928CA',
  },
  budgetOptionText: {
    fontSize: 14,
    color: '#6B7280',
  },
  budgetOptionTextSelected: {
    color: '#FFFFFF',
  },
  formTextArea: {
    height: 100,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    textAlignVertical: 'top',
    marginBottom: 24,
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#7928CA',
    paddingVertical: 16,
    borderRadius: 8,
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    marginRight: 8,
  },
});

export default StartupLandingScreen;
