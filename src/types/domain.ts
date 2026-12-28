export type OrgRole = 'org_admin' | 'event_coordinator' | 'access_staff';
export type EventStatus = 'draft' | 'published' | 'active' | 'finished' | 'cancelled';
export type RegistrationStatus = 'confirmed' | 'pending_review' | 'cancelled';
export type CheckInResult = 'green' | 'yellow' | 'red';
export type FieldType = 'text' | 'email' | 'phone' | 'number' | 'select' | 'textarea' | 'checkbox';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
  is_superadmin: boolean;
  created_at: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  tax_id: string | null;
  logo_url: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  website: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface OrganizationMember {
  id: string;
  organization_id: string;
  user_id: string;
  role: OrgRole;
  created_at: string;
  profiles?: Pick<Profile, 'id' | 'email' | 'full_name'>;
}

export interface TemplateTextLayout {
  nameY: number;
  docY: number;
  nameSize: number;
  docSize: number;
  textColor: string;
  showQr?: boolean;
}

export interface EventRecord {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  description: string | null;
  starts_at: string;
  ends_at: string;
  schedule_text: string | null;
  location: string | null;
  max_capacity: number;
  status: EventStatus;
  public_registration_enabled: boolean;
  allow_duplicate_document: boolean;
  allow_duplicate_email: boolean;
  require_privacy_consent: boolean;
  privacy_policy_url: string | null;
  privacy_notice_text: string | null;
  certificate_enabled: boolean;
  diploma_enabled?: boolean;
  carnet_enabled?: boolean;
  attendance_only?: boolean;
  is_recurring?: boolean;
  recurrence_rule?: 'single' | 'daily' | 'weekly' | 'custom';
  allow_multiple_checkins?: boolean;
  certificate_min_checkins: number;
  certificate_signer_name: string | null;
  certificate_signer_title: string | null;
  diploma_template_url?: string | null;
  carnet_template_url?: string | null;
  diploma_layout?: TemplateTextLayout;
  carnet_layout?: TemplateTextLayout;
  available_categories?: string[];
  created_at: string;
  updated_at: string;
}

export interface EventBranding {
  id: string;
  event_id: string;
  organizer_display_name: string | null;
  logo_url: string | null;
  cover_image_url: string | null;
  primary_color: string;
  secondary_color: string;
  background_color: string;
  welcome_title: string | null;
  welcome_message: string | null;
  access_instructions: string | null;
  show_platform_brand: boolean;
}

export interface RegistrationField {
  id: string;
  event_id: string;
  field_key: string;
  label: string;
  field_type: FieldType;
  is_system: boolean;
  is_enabled: boolean;
  is_required: boolean;
  options: string[];
  placeholder: string | null;
  sort_order: number;
}

export interface Attendee {
  id: string;
  organization_id: string;
  first_name: string;
  last_name: string;
  document_type: string;
  document_number: string;
  email: string;
  phone: string | null;
  company: string | null;
  job_title: string | null;
  city: string | null;
  privacy_consent_at: string | null;
  created_at: string;
}

export interface RegistrationWithAttendee {
  id: string;
  organization_id: string;
  event_id: string;
  attendee_id: string;
  registration_code: string;
  category?: string;
  status: RegistrationStatus;
  source: 'public' | 'admin' | 'import';
  custom_answers: Record<string, string | boolean | number>;
  checked_in_at: string | null;
  created_at: string;
  attendees: Attendee;
}

export interface CheckInAttempt {
  id: string;
  event_id: string;
  registration_id: string | null;
  scanned_by: string | null;
  method: 'qr_scan' | 'manual_lookup';
  result: CheckInResult;
  reason: string;
  device_info: string | null;
  created_at: string;
}

export interface CheckInResponse {
  status: CheckInResult;
  code: string;
  message: string;
  checked_in_at?: string;
  first_checkin_at?: string;
  attendee?: {
    full_name: string;
    document?: string;
    document_number: string;
    company?: string | null;
    registration_code?: string;
    category?: string;
  };
}

export interface EventDashboardStats {
  max_capacity: number;
  total_confirmed: number;
  checked_in: number;
  pending: number;
  cancelled: number;
  attendance_rate: number;
  registrations_by_day: { day: string; count: number }[];
  checkins_by_hour: { hour: string; count: number }[];
  by_category?: { category: string; count: number; checked_in: number }[];
}

export interface PublicEventPayload {
  event: EventRecord & {
    confirmed_count: number;
    remaining_capacity: number;
  };
  branding: EventBranding;
  fields: RegistrationField[];
}
