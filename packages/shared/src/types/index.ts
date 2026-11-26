export type UserRole = 'student';

export interface User {
  id: string;
  email: string;
  role: UserRole;
  email_verified_at: string | null;
  onboarded_at: string | null;
  created_at: string;
  last_login_at: string | null;
  deleted_at: string | null;
}

export interface UserProfile {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  dob: string | null;
  phone: string | null;
  city: string | null;
  class_grade: string | null;
  exam_type: string | null;
  target_exam_date: string | null;
  photo_file_id: string | null;
  username: string | null;
  language: string;
}

export interface UserSettings {
  user_id: string;
  theme: 'light' | 'dark' | 'system';
  ui_language: 'en' | 'hi';
  explain_language: 'en' | 'hi' | 'hinglish';
  reminders_enabled: boolean;
  reminder_time: string;
  email_reminders: boolean;
  timezone: string;
}

export interface SessionInfo {
  id: string;
  device_name: string;
  browser: string;
  approx_city: string;
  is_current: boolean;
  created_at: string;
  last_seen_at: string;
}

export interface SecurityEvent {
  id: string;
  user_id: string;
  event_type: 'password_changed' | 'email_changed' | 'new_device_login' | 'two_factor_enabled' | 'two_factor_disabled' | 'sessions_revoked';
  description: string;
  ip_address: string | null;
  approx_city: string | null;
  created_at: string;
}

export interface TwoFactorState {
  enabled: boolean;
  enabled_at: string | null;
}

// Syllabus Hierarchy
export type SyllabusLevel =
  | 'exam'
  | 'board_or_stage'
  | 'class_or_level'
  | 'stream'
  | 'subject'
  | 'section'
  | 'chapter'
  | 'subsection'
  | 'subtopic';

export interface SyllabusNode {
  id: string;
  version_id: string;
  parent_id: string | null;
  level: SyllabusLevel;
  name: string;
  sort_order: number;
  textbook: string | null;
  source_name: string | null;
  source_type: 'textbook' | 'official syllabus' | 'exam notification' | null;
  source_year: number | null;
  verified: boolean;
  verified_on: string | null;
  note: string | null;
}

export interface UserNode {
  id: string;
  user_id: string;
  parent_id: string | null;
  level: 'subject' | 'section' | 'chapter' | 'subsection' | 'subtopic';
  name: string;
  sort_order: number;
  template_node_id: string | null;
  edited: boolean;
  verified: boolean;
  source_note: string | null;
  icon: string | null;
  color: string | null;
  status: 'untouched' | 'in_progress' | 'done';
  class_id?: string | null;
  created_at: string;
  deleted_at: string | null;
  children?: UserNode[];
}

export type NoteSourceKind = 'photo' | 'pdf' | 'voice' | 'typed';
export type NoteStatus = 'uploading' | 'recognising' | 'ready' | 'partial' | 'failed';

export interface NoteLine {
  id: string;
  note_id: string;
  line_no: number;
  text: string;
  read_ok: boolean;
  confidence: number | null;
}

export interface Note {
  id: string;
  user_id: string;
  node_id: string;
  note_date: string;
  source_kind: NoteSourceKind;
  source_label: string | null;
  file_id: string | null;
  status: NoteStatus;
  created_at: string;
  lines?: NoteLine[];
}

// Study Pack Structures (PART C Shapes)
export type StudyPackType =
  | 'mind_map'
  | 'flowchart'
  | 'formula_sheet'
  | 'cheat_sheet'
  | 'flashcards'
  | 'daily_quiz';

export type StudyPackStatus =
  | 'generating'
  | 'draft'
  | 'approved'
  | 'failed'
  | 'reported_removed'
  | 'NO_PROCESS'
  | 'partial';

export interface SourceExcerpt {
  line_no: number;
  text: string;
}

export interface UncoveredLine {
  line_number: number;
  snippet: string;
}

export interface MindMapSubPoint {
  id: string;
  text: string;
  source_line: string;
  source_lines?: number[];
  note_id?: string | null;
  line_in_note?: number | null;
  note_label?: string | null;
  items?: MindMapSubPoint[]; // Level 3 sub-points
}

export interface MindMapBranch {
  id: string;
  text: string;
  source_line: string;
  source_lines?: number[];
  note_id?: string | null;
  line_in_note?: number | null;
  note_label?: string | null;
  items: MindMapSubPoint[];
}

export interface MindMapTree {
  title: string;
  branches: MindMapBranch[];
  uncovered_lines?: UncoveredLine[];
  meaningful_total?: number;
  meaningful_covered?: number;
  gap_fill_rounds?: number;
  gap_fill_added_lines?: number;
  total_gemini_calls?: number;
  total_duration_ms?: number;
  failed_chunks?: number[];
  failed_chunk_errors?: { chunk: number; code?: number; message: string }[];
  partial_reason?: string;
}

export interface MindMapNode {
  id: string;
  label: string;
  parent_id?: string | null;
  source_line?: number;
  unclear?: boolean;
}

export interface FlowchartStep {
  step_no: number;
  title: string;
  description: string;
  source_line?: number;
  unclear?: boolean;
}

export type FlowchartNodeType = 'start' | 'step' | 'decision' | 'end';

export interface FlowchartNode {
  id: string;
  type: FlowchartNodeType;
  text: string;
  source_lines: number[];
  source_line?: string;
  note_id?: string | null;
  line_in_note?: number | null;
  note_label?: string | null;
}

export interface FlowchartEdge {
  from: string;
  to: string;
  label?: string;
}

export interface FlowchartGraph {
  id: string;
  title: string;
  type?: 'process' | 'chapter_flow';
  nodes: FlowchartNode[];
  edges: FlowchartEdge[];
  cited_lines?: number[];
  failed?: boolean;
  error?: string;
}

export interface FlowchartData {
  charts: FlowchartGraph[];
  failed_charts?: string[];
  partial_reason?: string;
  empty_reason?: string;
  uncovered_lines?: UncoveredLine[];
  meaningful_total?: number;
  meaningful_covered?: number;
  gap_fill_rounds?: number;
  gap_fill_added_lines?: number;
  total_gemini_calls?: number;
  total_duration_ms?: number;
}

export interface FormulaVariable {
  symbol: string;
  meaning: string;
  unit?: string;
}

export interface FormulaItem {
  latex: string;
  name: string;
  meaning: string;
  variables: FormulaVariable[];
  when_to_use?: string;
  source_lines: number[];
  source_line?: string;
  note_id?: string | null;
  line_in_note?: number | null;
  note_label?: string | null;
  unclear?: boolean;
}

export interface CheatSheetPoint {
  text: string;
  source_lines: number[];
  key_terms?: string[];
  source_line?: string;
  note_id?: string | null;
  line_in_note?: number | null;
  note_label?: string | null;
}

export interface CheatSheetTable {
  heading: string;
  columns: string[];
  rows: string[][];
  source_lines: number[];
  source_line?: string;
}

export interface CheatSheetSection {
  heading: string;
  is_rules?: boolean;
  points?: CheatSheetPoint[];
  columns?: string[];
  rows?: string[][];
  source_lines?: number[];
  bullet_points?: Array<{
    text: string;
    source_line?: number;
    unclear?: boolean;
  }>;
}

export interface RemainderLine {
  line_no: number;
  line_numbers?: number[];
  range_label?: string;
  text: string;
}

export type CheatSheetLayout = 'grid' | 'cards';

export interface CheatSheetGridGroup {
  label: string;
  column_ids: string[];
}

export interface CheatSheetGridColumn {
  id: string;
  heading: string;
  figure_id?: string;
  definition_points?: string[];
}

export interface CheatSheetGridRow {
  id: string;
  label: string;
}

export interface CheatSheetGridCellFormula {
  latex: string;
  meaning?: string;
}

export interface CheatSheetGridCell {
  column_id: string;
  row_id: string;
  bullets: string[];
  formulas?: CheatSheetGridCellFormula[];
  source_lines: number[];
  source_line?: string;
  note_id?: string | null;
  note_label?: string | null;
  line_in_note?: number | null;
}

export interface CheatSheetGridRelation {
  latex: string;
  text: string;
  source_lines: number[];
  source_line?: string;
  note_id?: string | null;
  note_label?: string | null;
  line_in_note?: number | null;
}

export interface CheatSheetGridData {
  title?: string;
  groups?: CheatSheetGridGroup[];
  columns: CheatSheetGridColumn[];
  rows: CheatSheetGridRow[];
  cells: CheatSheetGridCell[];
  relations?: CheatSheetGridRelation[];
}

export interface CheatSheetPage {
  page_num: number;
  title: string;
  kind: 'grid' | 'cards';
  grid?: CheatSheetGridData;
  sections?: CheatSheetSection[];
  downgradedToCards?: boolean;
  layout_reason?: string;
}

export interface CheatSheetData {
  title?: string;
  layout?: CheatSheetLayout;
  downgradedToCards?: boolean;
  layout_reason?: string;
  grid?: CheatSheetGridData;
  sections: CheatSheetSection[];
  pages?: CheatSheetPage[];
  tables?: CheatSheetTable[];
  uncovered_lines?: UncoveredLine[];
  remainder_lines?: RemainderLine[];
  meaningful_total?: number;
  meaningful_covered?: number;
  gap_fill_rounds?: number;
  gap_fill_added_lines?: number;
  total_gemini_calls?: number;
  total_duration_ms?: number;
  partial_reason?: string;
  empty_reason?: string;
  is_long_note?: boolean;
  long_note_message?: string;
  unused_units?: string[];
}

export interface FormulaGroup {
  heading: string;
  formulas: FormulaItem[];
  figure_id?: string;
}

export interface FormulaSheetData {
  title?: string;
  groups: FormulaGroup[];
  uncovered_lines?: UncoveredLine[];
  remainder_lines?: RemainderLine[];
  formula_lines_total?: number;
  formula_lines_covered?: number;
  gap_fill_rounds?: number;
  gap_fill_added_lines?: number;
  total_gemini_calls?: number;
  total_duration_ms?: number;
  partial_reason?: string;
  empty_reason?: string;
  is_long_note?: boolean;
  long_note_message?: string;
  unused_units?: string[];
}

export type FlashcardType = 'definition' | 'formula' | 'concept' | 'example';

export interface FlashcardItem {
  id?: string;
  type?: FlashcardType;
  front: string;
  back: string;
  explanation?: string;
  formula?: string;
  figure_id?: string;
  source_units?: string[];
  source_lines?: number[];
  source_line?: number;
  unclear?: boolean;
  topic?: string;
  is_remainder?: boolean;
  tag?: string;
}

export interface FlashcardData {
  title?: string;
  cards: FlashcardItem[];
  remainder_cards: FlashcardItem[];
  meaningful_total?: number;
  meaningful_covered?: number;
  total_gemini_calls?: number;
  total_duration_ms?: number;
  is_long_note?: boolean;
  long_note_message?: string;
  partial_reason?: string;
}

export interface QuizQuestionItem {
  id?: string;
  question: string;
  options: string[]; // exactly 4 options
  correct_index: number;
  explanation: string;
  figure_id?: string;
  source_units?: string[];
  source_lines?: number[];
  source_line?: number | string;
  is_server_built?: boolean;
  attempted?: boolean;
  selected_index?: number;
  is_correct?: boolean;
  chunk_index?: number;
  reported?: boolean;
  type?: string;
  attempt?: any;
}

export interface QuizData {
  title?: string;
  questions: QuizQuestionItem[];
  server_questions?: QuizQuestionItem[];
  uncovered_units?: { unit_index: number; text: string; range_label: string; line_numbers: number[] }[];
  revise_units?: Array<{ unit_index: number; ref?: string; text: string; range_label: string; line_numbers: number[] }>;
  meaningful_total?: number;
  meaningful_covered?: number;
  covers_lines?: number;
  total_lines?: number;
  total_gemini_calls?: number;
  calls?: number;
  prompt_tokens?: number;
  output_tokens?: number;
  total_duration_ms?: number;
  is_long_note?: boolean;
  long_note_message?: string;
  partial_reason?: string;
  _rawText?: string;
}

export interface StudyPack {
  id: string;
  user_id: string;
  note_id: string;
  type: StudyPackType;
  status: StudyPackStatus;
  content: unknown;
  coverage_used: number | null;
  coverage_total: number | null;
  model: string | null;
  prompt_version: string | null;
  generated_at: string | null;
  approved_at: string | null;
}

// Mastery & Gamification
export type MasteryLevel = 'untouched' | 'weak' | 'medium' | 'strong';

export interface MasteryScore {
  node_id: string;
  level: MasteryLevel;
  score: number;
  updated_at: string;
}

export interface StreakInfo {
  current_streak: number;
  longest_streak: number;
  last_study_date: string | null;
  today_completed: boolean;
}

// Admin Types
export interface AdminUser {
  id: string;
  email: string;
  role: 'admin' | 'syllabus_editor';
  created_at: string;
}

export interface AdminOverviewStats {
  total_users: number;
  verified_users: number;
  signups_today: number;
  signups_this_week: number;
  signups_this_month: number;
}
