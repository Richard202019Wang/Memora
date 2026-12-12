export interface Note {
  id: number;
  title: string;
  content: string;
  createdAt: string;
  favorite?: boolean;
  voice?: boolean;
  hasImage?: boolean;
  alternateLanguage?: string | null;
  alternateTitle?: string | null;
  alternateDescription?: string | null;
  recognizedText?: string | null;
  photoDescription?: string | null;
  analysisStatus?: string | null;
}
export type Language = 'en' | 'zh';
export interface Session {
  csrfToken: string;
  username?: string;
  mailMode: 'smtp' | 'disabled' | 'preview';
  providers?: { google?: string };
  needsUsername?: boolean;
  needsLink?: boolean;
  linkBlocked?: boolean;
}
export interface Profile {
  displayName: string;
  username: string;
  bio: string;
  email: string;
  verified: boolean;
  googleLinked: boolean;
  hasPassword: boolean;
  noteCount: number;
}
