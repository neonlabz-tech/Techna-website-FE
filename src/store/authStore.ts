import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import type { AuthState, Student } from '../types';

const AUTH_STORAGE_KEY = 'techna-auth';
const TOKEN_STORAGE_KEYS = ['token', 'access_token', 'accessToken'];

// 'local'   -> "Remember me" ON: persisted in localStorage across browser restarts.
// 'session' -> "Remember me" OFF: persisted in sessionStorage so page reloads stay logged in.
let authStorageTarget: 'local' | 'session' =
  typeof window !== 'undefined' && window.localStorage.getItem(AUTH_STORAGE_KEY)
    ? 'local'
    : 'session';

const getLocalStorage = () =>
  typeof window === 'undefined' ? null : window.localStorage;

const getSessionStorage = () =>
  typeof window === 'undefined' ? null : window.sessionStorage;

const removeAuthData = (storage: Storage | null) => {
  if (!storage) return;
  storage.removeItem(AUTH_STORAGE_KEY);
  TOKEN_STORAGE_KEYS.forEach((key) => storage.removeItem(key));
};

const clearAllAuthStorages = () => {
  removeAuthData(getLocalStorage());
  removeAuthData(getSessionStorage());
};

const writeToken = (token: string, rememberMe: boolean) => {
  clearAllAuthStorages();

  const targetStorage = rememberMe ? getLocalStorage() : getSessionStorage();
  targetStorage?.setItem('token', token);
};

const isValidStudent = (data: unknown): data is Student => {
  if (!data || typeof data !== 'object') return false;

  const obj = data as Record<string, unknown>;

  if (obj.success === false || obj.message === 'Unauthorized') return false;

  return !!(obj.email || obj._id || obj.studentId);
};

const authStorage: StateStorage = {
  getItem: (name) => {
    return (
      getLocalStorage()?.getItem(name) ??
      getSessionStorage()?.getItem(name) ??
      null
    );
  },

  setItem: (name, value) => {
    try {
      const parsed = JSON.parse(value);

      if (!parsed?.state?.token) {
        clearAllAuthStorages();
        return;
      }
    } catch {
      return;
    }

    const targetStorage =
      authStorageTarget === 'local' ? getLocalStorage() : getSessionStorage();
    targetStorage?.setItem(name, value);
  },

  removeItem: () => {
    clearAllAuthStorages();
  },
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      isAuthenticated: false,
      student: null,
      token: null,
      hasHydrated: false,

      login: (student: Student | null, token: string, rememberMe = false) => {
        authStorageTarget = rememberMe ? 'local' : 'session';

        const validStudent = isValidStudent(student) ? student : null;

        if (student !== null && !validStudent) {
          console.warn(
            'login() received invalid student data — token saved, student cleared',
            student
          );
        }

        writeToken(token, rememberMe);

        set({
          isAuthenticated: true,
          student: validStudent,
          token,
        });
      },

      logout: () => {
        clearAllAuthStorages();

        set({
          isAuthenticated: false,
          student: null,
          token: null,
        });
      },

      updateStudent: (student: Student) => {
        if (!isValidStudent(student)) {
          console.warn('updateStudent() called with invalid data — ignoring', student);
          return;
        }

        set({ student });
      },

      setHasHydrated: (hasHydrated: boolean) => {
        set({ hasHydrated });
      },
    }),
    {
      name: AUTH_STORAGE_KEY,
      storage: createJSONStorage(() => authStorage),

      partialize: (state) => ({
        isAuthenticated: Boolean(state.isAuthenticated && state.token),
        student: state.student,
        token: state.token,
      }),

      onRehydrateStorage: () => (state) => {
        if (!state) return;

        const hasValidSession = Boolean(state.isAuthenticated && state.token);

        if (!hasValidSession) {
          clearAllAuthStorages();
          state.logout();
        }

        state.setHasHydrated(true);
      },
    }
  )
);