export type NavSection = 'dashboard' | 'conversations' | 'enquiries' | 'products' | 'followups' | 'settings';

export interface AuthUser {
  userId: string;
  companyId: string;
  role: 'owner' | 'salesperson';
  name: string;
  email: string;
}

export interface CompanyInfo {
  id: string;
  name: string;
  city?: string;
  phone?: string;
}

export interface DashboardData {
  metrics: {
    todaysEnquiries: number;
    newCustomersToday: number;
    totalCustomers: number;
    hotLeads: number;
    pendingFollowUps: number;
    overdueFollowUpsCount: number;
    convertedCustomers: number;
  };
  recentConversations: Array<{
    id: string;
    language: string;
    escalated: number;
    last_message_at: string;
    customer_name: string;
    customer_phone: string;
    enquiry_code: string | null;
    product_requirement: string | null;
    enquiry_status: string | null;
    last_message: string | null;
  }>;
  actionRequired: {
    overdueFollowUps: Array<{
      id: string;
      follow_up_date: string;
      notes: string | null;
      customer_name: string;
      customer_phone: string;
      enquiry_id: string;
      enquiry_code: string;
      product_requirement: string | null;
    }>;
    attentionEnquiries: Array<{
      id: string;
      enquiry_code: string;
      product_requirement: string | null;
      preferred_brand: string | null;
      budget: string | null;
      status: string;
      needs_review: number;
      review_reason: string | null;
      buying_urgency: string | null;
      customer_name: string;
      customer_phone: string;
    }>;
  };
}

export interface EnquiryItem {
  id: string;
  enquiry_code: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  customer_company_name: string | null;
  enquiry_date: string;
  enquiry_time: string;
  product_requirement: string | null;
  preferred_brand: string | null;
  model: string | null;
  configuration: string | null;
  budget: string | null;
  quantity: number | null;
  conversation_summary: string | null;
  buying_urgency: 'High' | 'Medium' | 'Low' | null;
  assigned_salesperson_id: string | null;
  salesperson_name: string | null;
  status: string;
  next_follow_up_date: string | null;
  last_conversation_date: string | null;
  order_value: number | null;
  lost_sale_reason: string | null;
  needs_review: number;
  review_reason: string | null;
}

export interface ProductItem {
  id: string;
  product_code: string;
  name: string;
  brand: string;
  model: string;
  category: string;
  specifications: string | null;
  selling_price: number;
  stock_quantity: number;
  availability: string;
  is_archived: number;
  updated_at: string;
}

export interface FollowUpItem {
  id: string;
  enquiry_id: string;
  customer_id: string;
  follow_up_date: string;
  status: string;
  displayStatus: string;
  isOverdue: boolean;
  notes: string | null;
  customer_name: string;
  customer_phone: string;
  enquiry_code: string;
  product_requirement: string | null;
  enquiry_status: string;
  salesperson_name: string | null;
  conversationHistory: Array<{ sender: string; content: string; created_at: string }>;
}
