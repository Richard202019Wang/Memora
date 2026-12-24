export type FileKind = 'image' | 'audio' | 'pdf' | 'web';
export interface Attachment {
  id: number;
  kind: FileKind;
  name: string;
  mimeType: string;
  size: number;
  cover: boolean;
  analysisStatus: 'pending' | 'ready' | 'failed';
  recognizedText?: string;
  photoDescription?: string;
  alternateLanguage?: string;
  alternateDescription?: string;
  sourceUrl?: string;
}
export interface Segment {
  ordinal: number;
  position: number;
  text: string;
}
export interface Locator {
  attachmentId: number;
  kind: FileKind;
  ordinal: number;
  position: number;
  name: string;
}
export interface Note {
  source?: import('./connectors').Source | null;
  purpose?: string | null;
  confirmedPurpose?: boolean;
  organized?: boolean;
  purposeRevision?: number;
  revision?: number;
  editRevision?: number;
  attachments?: Attachment[];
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
