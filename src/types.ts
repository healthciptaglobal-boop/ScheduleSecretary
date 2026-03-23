export interface ScheduleFile {
  name: string;
  url: string;
  type: string;
}

export interface Schedule {
  id?: string;
  userId: string;
  fromDate: string; // YYYY-MM-DD
  toDate?: string;
  fromTime?: string;
  toTime?: string;
  isAllDay?: boolean;
  isMonthly?: boolean;
  isWeekly?: boolean;
  isDaily?: boolean;
  activity: string;
  location?: string;
  description?: string;
  files?: ScheduleFile[];
  expenses?: number;
  income?: number;
  createdAt: any;
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  photoURL?: string;
  country?: string;
  language?: string;
  isSubscribed?: boolean;
  googleDriveFolderId?: string;
  googleSheetId?: string;
}

export type ViewType = 'home' | 'input' | 'calendar' | 'chat' | 'onboarding' | 'daily' | 'settings';
