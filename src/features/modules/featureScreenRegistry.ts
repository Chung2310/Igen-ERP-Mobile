import type { ComponentType } from 'react';
import type { ModuleDefinition } from '@/features/modules/moduleCatalog';
import { EmbeddedErpAssistantScreen } from '@/features/assistant/ErpAssistantScreen';
import { EmbeddedInternalChatScreen } from '@/features/chat/InternalChatScreen';
import { CrmScreen } from '@/features/crm/CrmScreen';
import { HrModuleScreen } from '@/features/hr/HrModuleScreen';
import { KnowledgeScreen } from '@/features/knowledge/KnowledgeScreen';
import { EmbeddedOverviewScreen } from '@/features/overview/OverviewHubScreen';
import { ResourcesScreen } from '@/features/ResourcesScreen';
import { MarketingScreen } from '@/features/marketing/MarketingScreen';
import { QuotationModuleScreen } from '@/features/quotation/QuotationModuleScreen';
import { InventoryModuleScreen } from '@/features/inventory/InventoryModuleScreen';
import { AccountManagementScreen } from '@/features/AccountsScreen';
import { RetailPartnersScreen } from '@/features/PartnersScreen';
import { LaborPartnersScreen } from '@/features/LaborPartnersScreen';
import { StudentPartnersScreen } from '@/features/StudentPartnersScreen';
import { WorkerManagementScreen } from '@/features/WorkerManagementScreen';
import { StudentManagementScreen } from '@/features/StudentManagementScreen';
import { RepairModuleScreen } from '@/features/RepairModuleScreen';
import { RetailModuleScreen } from '@/features/retail/RetailModuleScreen';
import { CustomerManagementScreen } from '@/features/CustomerManagementScreen';
import { AiPlansScreen } from '@/features/aiPlans/AiPlansScreen';

export type FeatureScreenProps = { module: ModuleDefinition };

// Import feature screens here as they are implemented; unregistered modules use the shared scaffold screen.
const featureScreens: Partial<Record<string, ComponentType<FeatureScreenProps>>> = {
  crm: CrmScreen,
  knowledge: KnowledgeScreen,
  overview: EmbeddedOverviewScreen,
  chat: EmbeddedInternalChatScreen,
  assistant: EmbeddedErpAssistantScreen,
  hr: HrModuleScreen,
  resources: ResourcesScreen,
  'social-marketing': MarketingScreen,
  quotes: QuotationModuleScreen,
  inventory: InventoryModuleScreen,
  users: AccountManagementScreen,
  'retail-partners': RetailPartnersScreen,
  'labor-partners': LaborPartnersScreen,
  'student-partners': StudentPartnersScreen,
  'worker-management': WorkerManagementScreen,
  'student-management': StudentManagementScreen,
  'repair-warranty': RepairModuleScreen,
  'retail-sales': RetailModuleScreen,
  'customer-management': CustomerManagementScreen,
  'ai-plans': AiPlansScreen,
};

export function getFeatureScreen(slug: string) {
  return featureScreens[slug];
}
