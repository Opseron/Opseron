/**
 * CRM Hero Module Configuration
 * 
 * This marks CRM as the primary/her module in the platform.
 * CRM gets priority features, best UI polish, and showcase status.
 * 
 * All other modules are secondary but fully functional.
 */

export const CRM_HERO_CONFIG = {
  /**
   * CRM is the hero module - gets priority treatment
   */
  isHero: true,
  
  /**
   * Module display priority (lower = more important)
   */
  priority: 1,
  
  /**
   * CRM-specific features that get priority development
   */
  features: {
    /**
     * AI-first selling - AI assistance built into every workflow
     */
    aiFirstSelling: {
      enabled: true,
      description: 'AI copilot integrated into every CRM workflow',
    },
    /**
     * Real-time collaboration on records
     */
    realTimeCollaboration: {
      enabled: true,
      description: 'Live presence, cursors, and instant sync',
    },
    /**
     * Advanced analytics dashboard
     */
    advancedAnalytics: {
      enabled: true,
      description: 'Customizable dashboards with AI insights',
    },
    /**
     * Pipeline visualization with AI insights
     */
    aiPipelineInsights: {
      enabled: true,
      description: 'Predictive deal scoring and risk detection',
    },
    /**
     * Email integration with AI drafting
     */
    emailAIIntegration: {
      enabled: true,
      description: 'AI-powered email drafting and follow-ups',
    },
  },
  
  /**
   * UI Polish - CRM gets the best UI treatment
   */
  ui: {
    /**
     * Use the latest SLDS design tokens
     */
    latestDesignTokens: true,
    /**
     * Enable advanced animations
     */
    advancedAnimations: true,
    /**
     * Show AI panel by default
     */
    showAiPanelDefault: true,
  },
};

/**
 * Secondary modules - fully functional but not hero priority
 */
export const SECONDARY_MODULES = [
  'leads',
  'quotations',
  'presales',
  'finance',
  'hr',
  'marketing',
  'projects',
  'tickets',
  'knowledge',
  'service',
  'procurement',
  'mrp',
  'vendors',
  'commerce',
  'catalog',
  'reports',
] as const;

/**
 * Check if a module should get hero treatment
 */
export function isHeroModule(moduleId: string): boolean {
  return moduleId === 'crm';
}

/**
 * Get module priority for sorting
 */
export function getModulePriority(moduleId: string): number {
  if (isHeroModule(moduleId)) return 1;
  
  const secondaryIndex = SECONDARY_MODULES.indexOf(moduleId as typeof SECONDARY_MODULES[number]);
  if (secondaryIndex >= 0) return secondaryIndex + 10;
  
  return 100; // Unknown modules go last
}

/**
 * Get CRM feature flags
 */
export function getCrmFeatures() {
  return CRM_HERO_CONFIG.features;
}