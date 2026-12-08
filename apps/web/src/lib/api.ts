/**
 * Smaran API Client with Slow-Start Detection & Offline awareness
 */

type SlowStartListener = (isSlow: boolean) => void;
const slowListeners: Set<SlowStartListener> = new Set();

export function subscribeSlowStart(listener: SlowStartListener) {
  slowListeners.add(listener);
  return () => slowListeners.delete(listener);
}

function notifySlowStart(isSlow: boolean) {
  slowListeners.forEach((l) => l(isSlow));
}

type OfflineListener = (isOffline: boolean) => void;
const offlineListeners: Set<OfflineListener> = new Set();

export function subscribeOffline(listener: OfflineListener) {
  offlineListeners.add(listener);
  return () => offlineListeners.delete(listener);
}

export function notifyOffline(isOffline: boolean) {
  offlineListeners.forEach((l) => l(isOffline));
}

type MockProviderListener = (isMock: boolean) => void;
const mockProviderListeners = new Set<MockProviderListener>();

export function subscribeMockProvider(listener: MockProviderListener) {
  mockProviderListeners.add(listener);
  return () => {
    mockProviderListeners.delete(listener);
  };
}

export function notifyMockProvider(isMock: boolean) {
  mockProviderListeners.forEach((l) => l(isMock));
}

let cachedCsrfToken = '';
let csrfPromise: Promise<string> | null = null;

export function clearCsrfToken(): void {
  cachedCsrfToken = '';
  csrfPromise = null;
}

async function getCsrfToken(): Promise<string> {
  if (cachedCsrfToken) return cachedCsrfToken;
  if (!csrfPromise) {
    csrfPromise = fetch('/api/auth/csrf-token', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        cachedCsrfToken = (data && data.csrfToken) || '';
        return cachedCsrfToken;
      })
      .catch(() => '')
      .finally(() => {
        csrfPromise = null;
      });
  }
  return csrfPromise;
}

interface RequestOptions extends RequestInit {
  timeoutMs?: number;
  _isCsrfRetry?: boolean;
}

async function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const isSlowTimer = setTimeout(() => {
    notifySlowStart(true);
  }, 3000); // 3 seconds threshold for Render cold-start

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs || 15000;
  const timeoutTimer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    ...((options.headers as Record<string, string>) || {}),
  };
  if (typeof FormData !== 'undefined' && options.body instanceof FormData) {
    delete headers['Content-Type'];
  } else if (!headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method) && !headers['X-CSRF-Token']) {
    try {
      const csrfToken = await getCsrfToken();
      if (csrfToken) {
        headers['X-CSRF-Token'] = csrfToken;
      }
    } catch {
      // continue without token
    }
  }

  try {
    const res = await fetch(endpoint, {
      ...options,
      cache: options.cache || 'no-store',
      credentials: 'include',
      signal: options.signal || controller.signal,
      headers,
    });

    clearTimeout(isSlowTimer);
    clearTimeout(timeoutTimer);
    notifySlowStart(false);
    notifyOffline(false);

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      // If 403 with CSRF error, drop cached token, fetch a fresh one and retry ONCE (never loop)
      const isCsrfError =
        res.status === 403 &&
        (data.csrf_error === 'INVALID_OR_MISSING_TOKEN' ||
          data.error?.toLowerCase().includes('csrf') ||
          data.message?.toLowerCase().includes('csrf'));

      if (isCsrfError && !options._isCsrfRetry && ['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
        clearCsrfToken();
        const freshToken = await getCsrfToken();
        const retryHeaders: Record<string, string> = {
          ...headers,
          'X-CSRF-Token': freshToken,
        };
        return request<T>(endpoint, {
          ...options,
          headers: retryHeaders,
          _isCsrfRetry: true,
        });
      }

      const errorMsg = data.error || data.message || `Request failed with status ${res.status}`;
      const error = new Error(errorMsg);
      (error as any).status = res.status;
      (error as any).code = data.code;
      (error as any).archivedId = data.archivedId;
      (error as any).storedName = data.storedName;
      (error as any).data = data;
      throw error;
    }

    return data as T;
  } catch (err: any) {
    clearTimeout(isSlowTimer);
    clearTimeout(timeoutTimer);
    notifySlowStart(false);

    // If fetch failed due to lack of network, notify offline
    if (
      !navigator.onLine ||
      err.name === 'TypeError' ||
      err.message?.includes('Failed to fetch') ||
      err.message?.includes('NetworkError')
    ) {
      notifyOffline(true);
    }

    if (err.name === 'AbortError') {
      const timeoutErr: any = new Error('Took too long. Retry.');
      timeoutErr.code = 'AI_TIMEOUT';
      timeoutErr.status = 504;
      throw timeoutErr;
    }
    throw err;
  }
}

export const api = {
  auth: {
    checkCapacity: () =>
      request<{
        full: boolean;
        current?: number;
        max?: number;
        message: string | null;
      }>('/api/auth/capacity'),

    signup: (data: {
      full_name: string;
      email: string;
      password: string;
      phone?: string;
      class_grade?: string;
      exam_type?: string;
      'cf-turnstile-response'?: string;
    }) =>
      request<{ success: boolean; email: string; message: string }>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    verifyOtp: async (data: { email: string; otp: string }) => {
      clearCsrfToken();
      const res = await request<{ success: boolean; user: any; redirect: string; message: string }>('/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      clearCsrfToken();
      return res;
    },

    resendOtp: (data: { email: string }) =>
      request<{ success: boolean; message: string }>('/api/auth/resend-otp', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    login: async (data: { email: string; password: string; 'cf-turnstile-response'?: string }) => {
      clearCsrfToken();
      const res = await request<{
        success?: boolean;
        requires_verification?: boolean;
        requires_2fa?: boolean;
        pending_token?: string;
        user?: any;
        email?: string;
        redirect?: string;
        message?: string;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      clearCsrfToken();
      return res;
    },

    verify2fa: (data: { pending_token: string; code: string; is_backup?: boolean }) =>
      request<{ success: boolean; user: any; redirect: string }>('/api/auth/2fa-verify', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    forgotPassword: (data: { email: string; 'cf-turnstile-response'?: string }) =>
      request<{ success: boolean; message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    resetPassword: (data: { token: string; new_password: string; 'cf-turnstile-response'?: string }) =>
      request<{ success: boolean; message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    logout: async () => {
      try {
        return await request<{ success: boolean }>('/api/auth/logout', {
          method: 'POST',
        });
      } finally {
        clearCsrfToken();
      }
    },

    getMe: () =>
      request<{ user: any; sessionId: string }>('/api/auth/me'),

    getGoogleStatus: () =>
      request<{ enabled: boolean }>('/api/auth/google/status'),
  },

  onboarding: {
    getPrefill: () =>
      request<{
        userId?: string;
        id?: string;
        email?: string;
        onboarded: boolean;
        onboarded_at: string | null;
        first_name: string;
        last_name: string;
        phone: string;
        student_type: string | null;
        stream: string | null;
        class_grade: string | null;
        exam_type: string | null;
        active_exam_id?: string | null;
        active_stage_id?: string | null;
        active_stream_id?: string | null;
        active_class_ids?: string[] | null;
        target_exam_date: string | null;
      }>('/api/onboarding/prefill'),

    getEligibility: () =>
      request<{
        rules: Array<{
          id: string;
          exam_family: string;
          exam: string | null;
          student_type: string;
          stream: string | null;
        }>;
      }>('/api/onboarding/eligibility'),

    getSubjectsPreview: (params: {
      exam_group: string;
      board?: string;
      class_num?: number | string;
      classes?: string[];
      stream?: string;
      other_family?: string;
      specific_exam?: string;
      stage?: string;
    }) => {
      const q = new URLSearchParams();
      if (params.exam_group) q.set('exam_group', params.exam_group);
      if (params.board) q.set('board', params.board);
      if (params.class_num) q.set('class_num', String(params.class_num));
      if (params.classes && params.classes.length > 0) q.set('classes', params.classes.join(','));
      if (params.stream) q.set('stream', params.stream);
      if (params.other_family) q.set('other_family', params.other_family);
      if (params.specific_exam) q.set('specific_exam', params.specific_exam);
      if (params.stage) q.set('stage', params.stage);
      return request<{
        subjects: Array<{
          id: string;
          name: string;
          sections: Array<{ id: string; name: string }>;
          chapterCount: number;
        }>;
      }>(`/api/onboarding/subjects-preview?${q.toString()}`);
    },

    complete: (data: {
      student_type?: string;
      stream?: string | null;
      exam_group: string;
      exam_details: any;
      subjects: any[];
      target_exam_date: string | null;
    }) =>
      request<{ success: boolean; message: string; onboarded_at: string; exam_type: string }>(
        '/api/onboarding/complete',
        {
          method: 'POST',
          body: JSON.stringify(data),
        }
      ),

    skip: () =>
      request<{ success: boolean; message: string; onboarded_at: string }>(
        '/api/onboarding/skip',
        {
          method: 'POST',
        }
      ),

    getCatalog: () =>
      request<{
        families: Array<{ id: string; name: string; display_label: string; sort_order: number }>;
        exams: Array<{ id: string; exam_family_id: string; name: string; display_label: string; sort_order: number }>;
        stages: Array<{ id: string; name: string; display_label: string; sort_order: number }>;
        streams: Array<{ id: string; name: string; display_label: string; sort_order: number }>;
        classes: Array<{ id: string; name: string; display_label: string; sort_order: number }>;
        subjects: Array<{ id: string; name: string; display_label: string; sort_order: number }>;
        exam_stages?: Array<{ exam_id: string; stage_id: string; stage_name: string; stage_label: string; min_sort: number }>;
      }>('/api/onboarding/catalog'),
  },

  dashboard: {
    getSummary: () =>
      request<{
        greeting: {
          studentName: string;
          firstName?: string;
          lastName?: string;
          fullName?: string;
          examType: string;
          targetExamDate: string | null;
          daysRemaining: number;
        };
        user?: {
          id: string;
          email: string;
          firstName?: string;
          lastName?: string;
          fullName?: string;
        };
        signals: {
          streakDays: number;
          totalXp: number;
          level: number;
          totalChapters: number;
          completedChapters: number;
          syllabusCoveredPercent: number;
        };
        revisionReminder: {
          dueCount: number;
          topics: Array<{ id: string; name: string; subject: string }>;
        };
        subjects: Array<{
          id: string;
          name: string;
          totalChapters: number;
          completedChapters: number;
          progressPercent: number;
          color: string;
        }>;
        chapters?: Array<{
          id: string;
          name: string;
          subject: string;
        }>;
        focusSessions?: Array<{
          subject: string;
          chapter: string;
          minutes: number;
          formattedDuration: string;
        }>;
        focusSummary?: {
          period: string;
          rows: Array<{
            subject: string;
            chapter: string;
            minutes: number;
            formattedDuration: string;
          }>;
          totalRows: number;
          moreCount: number;
        };
        plannedTopics?: Array<{
          id: string;
          name: string;
          subject: string;
          completed: boolean;
        }>;
        newStudent: boolean;
        todaysLoop: {
          currentStep: string;
          steps: Array<{
            key: 'plan' | 'study' | 'revise' | 'quiz';
            label: 'Plan' | 'Study' | 'Revise' | 'Quiz';
            stepNumber: '01' | '02' | '03' | '04';
            status: 'Done' | 'Next' | 'Later';
            done: boolean;
          }>;
        };
      }>('/api/dashboard/summary'),

    getFocusSummary: (period: string = 'today') =>
      request<{
        period: string;
        rows: Array<{
          subject: string;
          chapter: string;
          minutes: number;
          formattedDuration: string;
        }>;
        totalRows: number;
        moreCount: number;
      }>(`/api/dashboard/focus-summary?period=${encodeURIComponent(period)}`),

    saveFocusSession: (data: {
      chapterId?: string | null;
      nodeId?: string | null;
      mode: string;
      durationSeconds?: number;
      actualSeconds?: number;
      plannedSeconds?: number;
    }) =>
      request<{ success: boolean; session: any }>('/api/dashboard/focus-sessions', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    archiveSubject: (subjectId: string) =>
      request<{ success: boolean; message: string }>(`/api/dashboard/subjects/${subjectId}/archive`, {
        method: 'POST',
      }),

    restoreSubject: (subjectId: string) =>
      request<{ success: boolean; message: string }>(`/api/dashboard/subjects/${subjectId}/restore`, {
        method: 'POST',
      }),

    addCustomSubject: (name: string, color?: string) =>
      request<{ success: boolean; subject: any }>('/api/dashboard/subjects/custom', {
        method: 'POST',
        body: JSON.stringify({ name, color }),
      }),

    addCustomSection: (subjectId: string, name: string) =>
      request<{ success: boolean; section: any }>('/api/dashboard/sections/custom', {
        method: 'POST',
        body: JSON.stringify({ subjectId, name }),
      }),

    addCustomSubtopic: (chapterId: string, name: string) =>
      request<{ success: boolean; subtopic: any; chapterDemotedToInProgress?: boolean }>(
        '/api/dashboard/subtopics/custom',
        {
          method: 'POST',
          body: JSON.stringify({ chapterId, name }),
        }
      ),

    addCustomChapter: (subjectId: string, name: string, sectionId?: string, classId?: string) =>
      request<{ success: boolean; chapter: any }>('/api/dashboard/chapters/custom', {
        method: 'POST',
        body: JSON.stringify({ subjectId, name, sectionId, class_id: classId }),
      }),

    changeNodeClass: (nodeId: string, classId: string) =>
      request<{ success: boolean; node: any }>(`/api/dashboard/nodes/${nodeId}/class`, {
        method: 'PATCH',
        body: JSON.stringify({ class_id: classId }),
      }),

    updateNodeStatus: (nodeId: string, status: string) =>
      request<{ success: boolean; node: any; allSubtopicsDone?: boolean }>(
        `/api/dashboard/nodes/${nodeId}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        }
      ),

    renameNode: (nodeId: string, name: string) =>
      request<{ success: boolean; node: any }>(`/api/dashboard/nodes/${nodeId}/rename`, {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      }),

    deleteNode: (nodeId: string) =>
      request<{
        success: boolean;
        message: string;
        deletedId: string;
        name: string;
        level: string;
        deletedChaptersCount?: number;
      }>(`/api/dashboard/nodes/${nodeId}`, {
        method: 'DELETE',
      }),

    getDeletePreview: (nodeId: string) =>
      request<{
        id: string;
        name: string;
        level: string;
        isCustom: boolean;
        catalogId: string | null;
        childCount: number;
      }>(`/api/dashboard/nodes/${nodeId}/delete-preview`),

    archiveNode: (nodeId: string) =>
      request<{ success: boolean; message: string }>(`/api/dashboard/nodes/${nodeId}/archive`, {
        method: 'POST',
      }),

    restoreNode: (nodeId: string) =>
      request<{ success: boolean; message: string }>(`/api/dashboard/nodes/${nodeId}/restore`, {
        method: 'POST',
      }),

    changeEnrollment: (data: {
      examId: string;
      stageId?: string;
      streamId?: string;
      classId?: string;
      classIds?: string[];
      classes?: string[];
      allowedSubjectNames?: string[];
      student_type?: string;
      stream?: string | null;
    }) =>
      request<{ success: boolean; message: string }>('/api/dashboard/profile/enrollment', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    getStudyData: (subjectId?: string) =>
      request<{
        activeExam: {
          id: string;
          name: string;
          label: string;
          classGrade: string | null;
          stream: string | null;
          studentType: string | null;
        } | null;
        subjects: Array<{
          id: string;
          name: string;
          totalChapters: number;
          completedChapters: number;
          progressPercent: number;
          color: string;
          isCustom: boolean;
          status: string;
          catalogId?: string | null;
        }>;
        selectedSubject: {
          id: string;
          name: string;
          totalChapters: number;
          completedChapters: number;
          progressPercent: number;
          color: string;
          isCustom: boolean;
          status: string;
          catalogId?: string | null;
        } | null;
        sections: Array<{
          id: string;
          name: string;
          sortOrder: number;
          parentId: string;
          createdAt: string;
        }>;
        chapters: Array<{
          id: string;
          name: string;
          chapterNo: number;
          sortOrder: number;
          status: string;
          subjectId: string;
          subjectName: string;
          sectionId?: string;
          sectionName?: string;
          className?: string;
          catalogId: string | null;
          isCustom: boolean;
          statusChangedAt?: string | null;
          subtopics?: Array<{
            id: string;
            chapterId: string;
            name: string;
            status: string;
            sortOrder: number;
            createdAt?: string;
            statusChangedAt?: string | null;
          }>;
        }>;
        archivedChapters?: Array<{
          id: string;
          name: string;
          prevStatus: string;
          catalogId: string | null;
        }>;
        archivedSubjects?: Array<{
          id: string;
          name: string;
        }>;
        totals: {
          totalChapters: number;
          completedChapters: number;
          syllabusCoveredPercent: number;
        };
      }>(`/api/dashboard/study${subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : ''}`),

    resyncSyllabus: () =>
      request<{ success: boolean; addedCount: number; message: string }>('/api/dashboard/study/resync', {
        method: 'POST',
      }),
  },

  notes: {
    getNotes: (nodeId: string) =>
      request<{
        notes: Array<{
          id: string;
          user_id: string;
          enrollment_id: string;
          node_id: string;
          kind: 'text' | 'file';
          body?: string | null;
          file_original_name?: string | null;
          file_mime?: string | null;
          file_size_bytes?: number | string | null;
          created_at: string;
          updated_at: string;
        }>;
        collected?: Array<{
          id: string;
          user_id: string;
          enrollment_id: string;
          node_id: string;
          kind: 'text' | 'file';
          body?: string | null;
          file_original_name?: string | null;
          file_mime?: string | null;
          file_size_bytes?: number | string | null;
          created_at: string;
          updated_at: string;
          subtopic_id: string;
          subtopic_name: string;
        }>;
        use_own_notes?: boolean;
      }>(`/api/notes?node_id=${encodeURIComponent(nodeId)}`),

    saveTextNote: (nodeId: string, body: string) =>
      request<{
        success: boolean;
        note: {
          id: string;
          user_id: string;
          enrollment_id: string;
          node_id: string;
          kind: 'text' | 'file';
          body: string;
          created_at: string;
          updated_at: string;
        };
      }>('/api/notes/text', {
        method: 'POST',
        body: JSON.stringify({ node_id: nodeId, body }),
      }),

    uploadNote: async (nodeId: string, file: File) => {
      const formData = new FormData();
      formData.append('node_id', nodeId);
      formData.append('file', file);

      const controller = new AbortController();
      const timeoutTimer = setTimeout(() => controller.abort(), 60000);

      try {
        const res = await fetch('/api/notes/upload', {
          method: 'POST',
          credentials: 'include',
          signal: controller.signal,
          body: formData,
        });
        clearTimeout(timeoutTimer);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const err = new Error(data.error || 'Failed to upload file');
          (err as any).status = res.status;
          (err as any).code = data.code;
          throw err;
        }
        return data as {
          success: boolean;
          note: {
            id: string;
            user_id: string;
            enrollment_id: string;
            node_id: string;
            kind: 'file';
            file_original_name: string;
            file_mime: string;
            file_size_bytes: number;
            created_at: string;
            updated_at: string;
          };
        };
      } catch (err: any) {
        clearTimeout(timeoutTimer);
        throw err;
      }
    },

    deleteNote: (id: string) =>
      request<{ success: boolean; message: string }>(`/api/notes/${id}`, {
        method: 'DELETE',
      }),

    getNote: (id: string) =>
      request<{ success: boolean; note: any }>(`/api/notes/${id}`),

    readNote: (id: string) =>
      request<{ success: boolean; note: any; status: string }>(`/api/notes/${id}/read`, {
        method: 'POST',
      }),

    updateNoteText: (id: string, body: string) =>
      request<{ success: boolean; note: any }>(`/api/notes/${id}/text`, {
        method: 'PUT',
        body: JSON.stringify({ body }),
      }),

    updateSettings: (chapterId: string, useOwnNotes: boolean) =>
      request<{ success: boolean; use_own_notes: boolean }>('/api/notes/settings', {
        method: 'PUT',
        body: JSON.stringify({ chapter_id: chapterId, use_own_notes: useOwnNotes }),
      }),
  },

  planner: {
    getToday: () =>
      request<{
        day_id: string;
        plan_date: string;
        exam_type: string;
        items: Array<{
          id: string;
          node_id: string;
          chapter_name: string;
          subject_name: string;
          section_name?: string;
          hierarchy_path: string;
          planned: boolean;
          completed: boolean;
          planned_minutes: number;
          actual_seconds: number;
          focused_minutes: number;
          rolled_over_from?: string | null;
          sort_order: number;
          chapter_status: string;
        }>;
        backlog: Array<{
          id: string;
          node_id: string;
          original_date: string;
          chapter_name: string;
          subject_name: string;
          section_name?: string;
          hierarchy_path: string;
        }>;
        summary: {
          total_planned: number;
          total_completed: number;
          total_focused_minutes: number;
          progress_text: string;
        };
      }>('/api/planner/today'),

    addItem: (nodeId: string, plannedMinutes: number = 30) =>
      request<{
        message: string;
        item: {
          id: string;
          day_id: string;
          node_id: string;
          planned: boolean;
          completed: boolean;
          planned_minutes: number;
          sort_order: number;
        };
      }>('/api/planner/today/items', {
        method: 'POST',
        body: JSON.stringify({ node_id: nodeId, planned_minutes: plannedMinutes }),
      }),

    updateItem: (id: string, updates: { completed?: boolean; planned_minutes?: number; sort_order?: number }) =>
      request<{
        item: {
          id: string;
          day_id: string;
          node_id: string;
          planned: boolean;
          completed: boolean;
          planned_minutes: number;
          sort_order: number;
        };
      }>(`/api/planner/today/items/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      }),

    deleteItem: (id: string) =>
      request<{ success: boolean; id: string }>(`/api/planner/today/items/${id}`, {
        method: 'DELETE',
      }),

    rollover: () =>
      request<{ message: string; rolledOverCount: number }>('/api/planner/today/rollover', {
        method: 'POST',
      }),

    search: (q?: string) =>
      request<{
        chapters: Array<{
          id: string;
          name: string;
          subject_name: string;
          section_name?: string;
          hierarchy_path: string;
          status: string;
          is_planned_today: boolean;
        }>;
      }>(`/api/planner/search${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  },

  plan: {
    get: (date?: string) =>
      request<{
        success: boolean;
        date: string;
        items: Array<{
          id: string;
          plan_date: string;
          node_id: string;
          subtopic_id?: string;
          target_minutes?: number;
          sort_order: number;
          chapter_name: string;
          chapter_status: string;
          class_id?: string;
          subject_name: string;
        }>;
      }>(`/api/plan${date ? `?date=${encodeURIComponent(date)}` : ''}`),

    create: (data: { node_id: string; subtopic_id?: string; target_minutes?: number; date?: string }) =>
      request<{ success: boolean; item: any }>('/api/plan', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    delete: (id: string) =>
      request<{ success: boolean; id: string }>(`/api/plan/${id}`, {
        method: 'DELETE',
      }),

    getAvailableChapters: () =>
      request<{
        success: boolean;
        subjects: Array<{ id: string; name: string; color?: string; totalChapters?: number }>;
        chapters: Array<{
          id: string;
          name: string;
          subjectId: string;
          subjectName: string;
          classId?: string;
          className?: string;
          classSortOrder?: number;
          chapterNo: number;
          sortOrder: number;
          status: string;
          isCustom: boolean;
          subtopics?: any[];
        }>;
      }>('/api/plan/available-chapters'),
  },

  timer: {
    get: () =>
      request<{
        timer: {
          user_id: string;
          enrollment_id: string;
          node_id: string;
          mode: 'pomodoro' | 'countdown' | 'stopwatch';
          started_at: string;
          target_seconds?: number;
          elapsed_seconds: number;
          is_paused: boolean;
          paused_total_seconds: number;
          last_ping_at: string;
          chapter: {
            id: string;
            name: string;
            subject: string;
            class_id?: string;
            status: string;
          };
        } | null;
      }>('/api/timer'),

    start: (data: { node_id: string; mode: string; target_seconds?: number }) =>
      request<{ success: boolean; timer: any }>('/api/timer/start', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    pause: () =>
      request<{ success: boolean; timer: any; is_paused: boolean }>('/api/timer/pause', {
        method: 'POST',
      }),

    resume: () =>
      request<{ success: boolean; timer: any; is_paused: boolean }>('/api/timer/resume', {
        method: 'POST',
      }),

    ping: () =>
      request<{ success: boolean }>('/api/timer/ping', {
        method: 'POST',
      }),

    stop: () =>
      request<{
        success: boolean;
        discarded: boolean;
        seconds: number;
        sessions?: any[];
        message?: string;
      }>('/api/timer/stop', {
        method: 'POST',
      }),
  },

  today: {
    get: (date?: string) =>
      request<{
        date: string;
        total_focus_seconds: number;
        total_focus_minutes: number;
        plan_items: any[];
        also_studied: any[];
        active_timer: any | null;
        is_closed?: boolean;
        closed_record?: any | null;
        streak?: number;
        total_xp?: number;
        xp_today?: number;
      }>(`/api/today${date ? `?date=${encodeURIComponent(date)}` : ''}`),

    getCloseStatus: (date?: string) =>
      request<{
        date: string;
        is_closed: boolean;
        closed_record: any | null;
      }>(`/api/today/close-status${date ? `?date=${encodeURIComponent(date)}` : ''}`),

    close: (data?: {
      date?: string;
      actions?: Array<{ item_id: string; action: 'move_to_tomorrow' | 'remove' }>;
    }) =>
      request<{
        success: boolean;
        already_closed: boolean;
        message: string;
        summary: {
          day: string;
          total_focus_minutes: number;
          planned_done: number;
          planned_total: number;
          unplanned_studied: number;
          xp_earned: number;
          plan_bonus_awarded?: boolean;
          streak_days: number;
        };
      }>('/api/today/close', {
        method: 'POST',
        body: JSON.stringify(data || {}),
      }),
  },

  revisions: {
    get: (params?: { show_all_overdue?: boolean }) =>
      request<{
        due_today: any[];
        overdue: any[];
        upcoming: any[];
        total_overdue_count: number;
        has_more_overdue: boolean;
      }>(`/api/revisions${params?.show_all_overdue ? '?show_all_overdue=true' : ''}`),

    schedule: (data: { node_id: string; date: string; repeat_pattern?: 'none' | 'every_3_days' | 'weekly' }) =>
      request<{ success: boolean; revision: any }>('/api/revisions', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    delete: (id: string) =>
      request<{ success: boolean; id: string }>(`/api/revisions/${id}`, {
        method: 'DELETE',
      }),

    complete: (
      id: string,
      data: { feedback?: 'easy' | 'okay' | 'hard'; session_id?: string; seconds_studied?: number }
    ) =>
      request<{
        success: boolean;
        revision_id: string;
        xp_awarded: number;
        streak_active: boolean;
      }>(`/api/revisions/${id}/complete`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    planToday: (data: { node_id: string; target_minutes?: number }) =>
      request<{ success: boolean; item?: any; already_planned?: boolean }>('/api/revisions/plan-today', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    getChapterContent: (nodeId: string) =>
      request<{
        success: boolean;
        chapter: any;
        breadcrumb: string[];
        subtopics: Array<{ id: string; name: string; status: string; sort_order: number }>;
      }>(`/api/revisions/chapter/${encodeURIComponent(nodeId)}`),
  },

  notifications: {
    get: () =>
      request<{
        notifications: Array<{
          id: string;
          kind: string;
          payload: {
            title?: string;
            message?: string;
            link?: string;
            count?: number;
            chapter_name?: string;
          };
          channel: string;
          sent_at: string;
          read_at: string | null;
        }>;
        unread_count: number;
      }>('/api/notifications'),

    markRead: (id: string) =>
      request<{ success: boolean; notification: any }>(`/api/notifications/${id}/read`, {
        method: 'PATCH',
      }),

    markAllRead: () =>
      request<{ success: boolean }>('/api/notifications/read-all', {
        method: 'POST',
      }),
  },

  reminders: {
    getSettings: () =>
      request<{
        reminders_enabled: boolean;
        revision_reminders: boolean;
        morning_reminder_time: string;
        study_reminders: boolean;
        close_day_reminders: boolean;
        evening_reminder_time: string;
        streak_reminders: boolean;
        is_paused_today: boolean;
        timer_alarm_enabled: boolean;
        timer_alarm_sound: string;
        timer_alarm_volume: number;
        timer_alarm_vibrate: boolean;
      }>('/api/reminders/settings'),

    updateSettings: (data: {
      reminders_enabled?: boolean;
      revision_reminders?: boolean;
      morning_reminder_time?: string;
      study_reminders?: boolean;
      close_day_reminders?: boolean;
      evening_reminder_time?: string;
      streak_reminders?: boolean;
      pause_all_today?: boolean;
      timer_alarm_enabled?: boolean;
      timer_alarm_sound?: string;
      timer_alarm_volume?: number;
      timer_alarm_vibrate?: boolean;
    }) =>
      request<{ success: boolean }>('/api/reminders/settings', {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),

    triggerCheck: (force = false) =>
      request<{ success: boolean }>('/api/reminders/trigger-check', {
        method: 'POST',
        body: JSON.stringify({ force }),
      }),
  },
  studyPack: {
    generate: (
      nodeId: string,
      kind: string,
      runId?: string,
      selectedNoteIds?: string[],
      setLabel?: string,
      extraHeaders?: Record<string, string>,
      testForceFail?: boolean,
      isRetry?: boolean
    ) =>
      request<any>('/api/study-pack/generate', {
        method: 'POST',
        headers: extraHeaders,
        body: JSON.stringify({
          node_id: nodeId,
          kind,
          run_id: runId,
          selected_note_ids: selectedNoteIds,
          set_label: setLabel,
          test_force_fail: testForceFail,
          is_retry: isRetry,
        }),
        timeoutMs: 180000,
      }),

    refund: (runId: string) =>
      request<{ success: boolean; refunded: boolean; deleted_usage_count: number }>(
        '/api/study-pack/refund',
        {
          method: 'POST',
          body: JSON.stringify({ run_id: runId }),
        }
      ),

    startRun: (
      nodeId: string,
      selectedNoteIds?: string[],
      setLabel?: string,
      isRetry?: boolean,
      runId?: string
    ) =>
      request<{ run: any }>('/api/study-pack/start-run', {
        method: 'POST',
        body: JSON.stringify({
          node_id: nodeId,
          selected_note_ids: selectedNoteIds,
          set_label: setLabel,
          is_retry: isRetry,
          run_id: runId,
        }),
      }),

    getActiveRun: (nodeId: string) =>
      request<{ active_run: any | null }>(`/api/study-pack/active-run?node_id=${encodeURIComponent(nodeId)}`),

    dismissActiveRun: (runId: string) =>
      request<{ success: boolean }>(`/api/study-pack/active-run/${encodeURIComponent(runId)}`, {
        method: 'DELETE',
      }),

    getPacks: (nodeId: string) =>
      request<{ sets: any[]; packs: any[] }>(`/api/study-pack?node_id=${encodeURIComponent(nodeId)}`),

    deleteSet: (runId: string) =>
      request<{ success: boolean; deleted_count: number }>(`/api/study-pack/sets/${encodeURIComponent(runId)}`, {
        method: 'DELETE',
      }),

    getScope: (nodeId: string) =>
      request<{
        notes: Array<{
          id: string;
          label: string;
          node_id: string;
          kind: 'text' | 'file';
          title?: string;
          body?: string | null;
          file_original_name?: string | null;
          file_mime?: string | null;
          file_size_bytes?: number | string | null;
          ocr_status?: string | null;
          ocr_error_code?: string | null;
          version: number;
          created_at: string;
          updated_at?: string | null;
        }>;
        unreadFiles: Array<{
          id: string;
          label: string;
          node_id: string;
          kind: 'file';
          file_original_name: string;
          file_mime?: string;
          file_size_bytes?: number;
          ocr_status?: 'reading' | 'failed' | 'partial' | 'read' | 'none' | null;
          ocr_unread?: any;
          ocr_engine?: string | null;
          created_at: string;
        }>;
        totalLines: number;
        lines: Array<{
          n: number;
          note_id: string;
          note_label: string;
          line_in_note: number;
          text: string;
        }>;
        isChapter?: boolean;
      }>(`/api/study-pack/scope?node_id=${encodeURIComponent(nodeId)}`),

    getPack: (id: string) =>
      request<any>(`/api/study-pack/${id}`),

    approve: (id: string) =>
      request<any>(`/api/study-pack/${id}/approve`, {
        method: 'POST',
      }),

    report: (id: string, reason?: string, item_n?: number) =>
      request<any>(`/api/study-pack/${id}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason || 'This looks wrong', item_n }),
      }),

    attemptQuiz: (id: string, item_n: number, selected_index: number) =>
      request<any>(`/api/study-pack/${id}/items/${item_n}/attempt`, {
        method: 'POST',
        body: JSON.stringify({ selected_index }),
      }),

    retryFailedParts: (id: string) =>
      request<{ pack: any; message?: string }>(`/api/study-pack/${encodeURIComponent(id)}/retry-failed-parts`, {
        method: 'POST',
      }),
  },

  ai: {
    getUsage: async () => {
      const data = await request<{
        provider?: 'mock' | 'real' | string;
        used: number;
        limit: number;
        remaining: number;
        student_daily_calls?: number;
        calls_used?: number;
        calls_remaining?: number;
        chat_daily_calls?: number;
        chat_calls_used?: number;
        chat_calls_remaining?: number;
        chat_calls_limit?: number;
        ai_daily_limit?: number;
        ocr_used?: number;
        ocr_limit?: number;
        ocr_remaining?: number;
        ocr_pages_used?: number;
        ocr_pages_limit?: number;
        ocr_pages_remaining?: number;
        ocr_max_pages_per_file?: number;
        ocr_max_pages_typed?: number;
        ocr_max_file_size_mb?: number;
        max_students?: number;
        gemini_calls_today?: number;
        gemini_calls_limit?: number;
        resets_at?: string;
        resets_at_time?: string;
        day: string;
      }>('/api/ai/usage');
      if (data && data.provider) {
        notifyMockProvider(data.provider === 'mock');
      }
      return data;
    },

    explain: (pack_id: string, item_n: number, language: string = 'english') =>
      request<{ explanation: string; ai_generated: boolean; language: string }>('/api/ai/explain', {
        method: 'POST',
        body: JSON.stringify({ pack_id, item_n, language }),
      }),

    chat: (
      node_id: string,
      message: string,
      thread_id?: string,
      mode: 'notes' | 'explain' | 'numerical' | 'alternate' = 'notes',
      client_request_id?: string,
      language?: string,
      parent_message_id?: string,
      worked_numerical_example?: boolean
    ) =>
      request<{
        thread_id?: string;
        message_id?: string;
        found?: boolean;
        answer?: any;
        reply?: string;
        label?: string;
        summary?: string;
        sections?: Array<{
          title: string;
          explanation: string;
          formulas?: Array<{ formula: string; meaning: string }>;
          example?: string;
        }>;
        explanation?: string;
        example?: string;
        formulas?: Array<{ formula: string; meaning: string }>;
        kind?: string;
        suggestion?: string;
        parent_message_id?: string;
        ladder_state?: string;
        ladder_unlocked?: string[];
        citations?: Array<{ line: string; quote: string; line_text: string }>;
        message?: string;
        next_action?: string;
        noNotes?: boolean;
        calls_remaining?: number;
        chat_calls_remaining?: number;
        chat_calls_used?: number;
        calls_used?: number;
        model?: string;
        attempts?: number;
        ai_generated?: boolean;
        idempotent?: boolean;
      }>('/api/ai/chat', {
        method: 'POST',
        timeoutMs: 75000,
        body: JSON.stringify({
          node_id,
          message,
          thread_id,
          mode,
          client_request_id,
          language,
          parent_message_id,
          worked_numerical_example,
        }),
      }),

    getChatThreads: (node_id: string) =>
      request<{
        threads: Array<{
          id: string;
          user_id: string;
          enrollment_id: string;
          node_id: string;
          title: string;
          pinned: boolean;
          created_at: string;
          updated_at: string;
        }>;
      }>(`/api/ai/chat/threads?node_id=${encodeURIComponent(node_id)}`),

    getThreadMessages: (thread_id: string) =>
      request<{
        thread: {
          id: string;
          title: string;
          node_id: string;
          created_at: string;
          updated_at: string;
        };
        messages: Array<{
          id: string;
          thread_id: string;
          node_id?: string;
          sender?: 'student' | 'ai';
          mode?: 'notes' | 'explain' | 'numerical' | 'alternate';
          language?: string;
          question?: string;
          question_text?: string | null;
          answer?: any;
          answer_text?: string | null;
          citations?: Array<{ line: string; quote: string; line_text: string }> | null;
          parent_message_id?: string | null;
          ladder_unlocked?: string[];
          attempt_text?: string | null;
          understood?: boolean | null;
          model?: string;
          attempts?: number;
          status: 'complete' | 'failed';
          reason_code?: string | null;
          flagged?: boolean;
          flag_reason?: string | null;
          created_at: string;
        }>;
      }>(`/api/ai/chat/threads/${encodeURIComponent(thread_id)}/messages`),

    deleteChatThread: (thread_id: string) =>
      request<{ success: boolean; message: string }>(`/api/ai/chat/threads/${encodeURIComponent(thread_id)}`, {
        method: 'DELETE',
      }),

    flagChatMessage: (message_id: string, reason?: string) =>
      request<{ success: boolean; flagged: boolean; message: string }>(`/api/ai/chat/messages/${encodeURIComponent(message_id)}/flag`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),

    unlockChatMessage: (
      message_id: string,
      data: {
        level: 'hint' | 'steps' | 'full_solution' | 'solved_example';
        attempt?: string;
        skipped?: boolean;
      }
    ) =>
      request<{
        message_id: string;
        level: string;
        content: any;
        ladder_unlocked: string[];
        already_unlocked?: boolean;
      }>(`/api/ai/chat/messages/${encodeURIComponent(message_id)}/unlock`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    markChatUnderstood: (message_id: string, understood: boolean) =>
      request<{
        success: boolean;
        message_id: string;
        understood: boolean;
      }>(`/api/ai/chat/messages/${encodeURIComponent(message_id)}/understood`, {
        method: 'POST',
        body: JSON.stringify({ understood }),
      }),

    saveChatToNotes: (message_id: string) =>
      request<{
        success: boolean;
        note_id: string;
        already_saved?: boolean;
      }>(`/api/ai/chat/messages/${encodeURIComponent(message_id)}/save-to-notes`, {
        method: 'POST',
      }),
  },

  mistakes: {
    list: (params?: { status?: string; subject_id?: string }) => {
      const sp = new URLSearchParams();
      if (params?.status) sp.set('status', params.status);
      if (params?.subject_id) sp.set('subject_id', params.subject_id);
      const query = sp.toString() ? `?${sp.toString()}` : '';
      return request<{
        mistakes: any[];
        counts: { all: number; open: number; revising: number; mastered: number };
      }>(`/api/mistakes${query}`);
    },
    count: () => request<{ count: number }>('/api/mistakes/count'),
    create: (data: {
      question: string;
      correct_answer: string;
      user_answer?: string;
      explanation?: string;
      subject_id?: string;
      topic_id?: string;
    }) =>
      request<any>('/api/mistakes', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    markMastered: (id: string) =>
      request<{ success: boolean; mistake: any }>(`/api/mistakes/${encodeURIComponent(id)}/master`, {
        method: 'POST',
      }),
    delete: (id: string) =>
      request<{ success: boolean; deleted_id: string }>(`/api/mistakes/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
  },

  recall: {
    getDue: (limit: number = 10) =>
      request<{ items: any[]; total_due: number; next_due_at: string | null; limit: number }>(
        `/api/recall/due?limit=${limit}`
      ),
    count: () =>
      request<{ due_count: number; next_due_at: string | null }>('/api/recall/count'),
    review: (data: { id?: string; item_type?: string; item_key?: string; rating: 'known' | 'again' }) =>
      request<{
        success: boolean;
        box: number;
        streak_correct: number;
        due_at: string;
        mastered?: boolean;
        old_box?: number;
      }>('/api/recall/review', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },

  progress: {
    getHeatmap: () =>
      request<{
        days: Array<{
          date: string;
          focus_minutes: number;
          study_events_count: number;
          points: number;
          level: number;
          details: {
            focus_minutes: number;
            quiz_questions: number;
            flashcards_reviewed: number;
            mistakes_resolved: number;
            points: number;
          };
        }>;
        stats: {
          current_streak: number;
          longest_streak: number;
          total_active_days: number;
          total_points: number;
        };
        thresholds: number[];
      }>('/api/progress/heatmap'),
  },

  reports: {
    getWeekly: (week?: string) => {
      const q = week ? `?week=${encodeURIComponent(week)}` : '';
      return request<{
        week_key: string;
        start_date: string;
        end_date: string;
        study_minutes: number;
        active_days: number;
        quiz_questions: number;
        quiz_accuracy_pct: number;
        flashcards_reviewed: number;
        mistakes_added: number;
        mistakes_fixed: number;
        best_day: string;
        best_day_minutes: number;
        subjects: Array<{ subject_id: string; name: string; minutes: number; color: string; pct: number }>;
        diff: {
          study_minutes_diff: number;
          active_days_diff: number;
          quiz_accuracy_diff: number;
          mistakes_fixed_diff: number;
        };
        tips: string[];
      }>(`/api/reports/weekly${q}`);
    },
  },

  user: {
    getProfileCompletion: () =>
      request<{
        completion_pct: number;
        completed_count: number;
        total_count: number;
        items: Record<string, boolean>;
        profile: {
          first_name: string;
          last_name: string;
          class_grade: string;
          exam_type: string;
          target_exam_date: string | null;
          avatar_choice: string | null;
          photo_file_id: string | null;
          daily_study_goal_minutes: number | null;
          days_until_target: number | null;
        };
        xp_awarded_already: boolean;
      }>('/api/user/profile-completion'),

    updateProfile: (data: {
      first_name?: string;
      last_name?: string;
      class_grade?: string;
      exam_type?: string;
      target_exam_date?: string | null;
      avatar_choice?: string;
      daily_study_goal_minutes?: number;
    }) =>
      request<{
        success: boolean;
        profile: any;
        completion: {
          completion_pct: number;
          completed_count: number;
          total_count: number;
          items: Record<string, boolean>;
          just_completed_100: boolean;
          xp_awarded: boolean;
        };
      }>('/api/user/profile', {
        method: 'PUT',
        body: JSON.stringify(data),
      }),

    getAvatar: () =>
      request<{
        avatar_type: string | null;
        avatar_value: string | null;
        avatar_bg: string | null;
        has_photo: boolean;
      }>('/api/profile/avatar', {
        headers: { Accept: 'application/json' },
      }),

    updateAvatar: (data: {
      avatar_type: 'emoji' | 'preset' | 'photo';
      avatar_value: string;
      avatar_bg?: string | null;
    }) =>
      request<{
        success: boolean;
        avatar_type: string;
        avatar_value: string;
        avatar_bg: string | null;
        completion: any;
      }>('/api/profile/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),

    uploadAvatarPhoto: (fileOrBase64: File | Blob | string, filename?: string) => {
      if (typeof fileOrBase64 === 'string') {
        return request<{
          success: boolean;
          avatar_type: string;
          avatar_value: string;
          completion: any;
        }>('/api/profile/avatar/photo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ photo_base64: fileOrBase64, filename }),
        });
      } else {
        const formData = new FormData();
        formData.append('file', fileOrBase64, filename || 'avatar.png');
        return request<{
          success: boolean;
          avatar_type: string;
          avatar_value: string;
          completion: any;
        }>('/api/profile/avatar/photo', {
          method: 'POST',
          body: formData,
        });
      }
    },

    deleteAvatar: () =>
      request<{
        success: boolean;
        avatar_type: null;
        avatar_value: null;
        avatar_bg: null;
        completion: any;
      }>('/api/profile/avatar', {
        method: 'DELETE',
      }),
  },

  leaderboard: {
    get: (params?: { period?: string; exam?: string }) => {
      const q = new URLSearchParams();
      if (params?.period) q.set('period', params.period);
      if (params?.exam) q.set('exam', params.exam);
      const qs = q.toString() ? `?${q.toString()}` : '';
      return request<{
        period: string;
        exam: string;
        total_participants: number;
        entries: Array<{
          rank: number;
          display_name: string;
          avatar_choice: string;
          points: number;
          streak_days: number;
          trend: 'up' | 'down' | 'same';
          is_current_user: boolean;
        }>;
        current_user: {
          rank: number;
          points: number;
          streak_days: number;
          trend: 'up' | 'down' | 'same';
          opted_in: boolean;
          display_name: string;
          is_in_top_20: boolean;
        };
      }>(`/api/leaderboard${qs}`);
    },

    getSettings: () =>
      request<{
        opted_in: boolean;
        display_name: string;
      }>('/api/leaderboard/settings'),

    updateSettings: (data: { opted_in: boolean; display_name?: string }) =>
      request<{
        success: boolean;
        opted_in: boolean;
        display_name: string;
      }>('/api/leaderboard/settings', {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
  },

  devices: {
    list: () =>
      request<{
        current_device_id?: string;
        devices: Array<{
          id: string;
          device_name: string;
          approx_city: string;
          ip: string;
          last_seen_at: string;
          created_at: string;
          is_current: boolean;
        }>;
      }>('/api/settings/devices'),

    logout: (id: string) =>
      request<{ success: boolean; is_current: boolean; message: string }>(
        `/api/settings/devices/${id}`,
        { method: 'DELETE' }
      ),

    logoutAllOther: () =>
      request<{ success: boolean; revoked_count: number; message: string }>(
        '/api/settings/devices',
        { method: 'DELETE' }
      ),
  },

  security: {
    getEvents: () =>
      request<{
        events: Array<{
          id: string;
          event_type: string;
          description: string;
          ip: string;
          approx_city: string;
          created_at: string;
        }>;
      }>('/api/settings/security-events'),
  },

  twoFactor: {
    getStatus: () =>
      request<{
        enabled: boolean;
        enabled_at: string | null;
      }>('/api/auth/2fa/status'),

    setup: (password: string) =>
      request<{
        secret: string;
        qr_code_url: string;
        backup_codes: string[];
      }>('/api/auth/2fa/setup', {
        method: 'POST',
        body: JSON.stringify({ password }),
      }),

    enable: (code: string) =>
      request<{
        success: boolean;
        message: string;
      }>('/api/auth/2fa/enable', {
        method: 'POST',
        body: JSON.stringify({ code }),
      }),

    disable: (password: string) =>
      request<{
        success: boolean;
        message: string;
      }>('/api/auth/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ password }),
      }),
  },

  privacy: {
    getExportStatus: () =>
      request<{
        status: 'idle' | 'preparing' | 'ready' | 'error';
        download_token: string | null;
        expires_at: string | null;
      }>('/api/settings/data-export/status'),

    requestExport: () =>
      request<{
        status: 'ready';
        download_token: string;
        expires_at: string;
        message: string;
      }>('/api/settings/data-export/request', {
        method: 'POST',
      }),

    deleteAccount: (password: string, confirmation: string) =>
      request<{
        success: boolean;
        message: string;
      }>('/api/settings/account/delete', {
        method: 'POST',
        body: JSON.stringify({ password, confirmation }),
      }),
  },
};


