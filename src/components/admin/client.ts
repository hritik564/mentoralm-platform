'use client';
import { useEffect, useState } from 'react';
export async function adminRequest<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const bodyLimit =
    /\/enrollment\/csv-(preview|confirm)$/.test(path) ||
    path.startsWith('quiz-builder/')
      ? 65536
      : 16384;
  if (
    body !== undefined &&
    (path.startsWith('academic/') || path.startsWith('quiz-builder/')) &&
    new Blob([JSON.stringify(body)]).size > bodyLimit
  )
    throw Error(
      'This content is too long to save in one editor. Split it into smaller learning items or shorten the text/options.',
    );
  const response = await fetch(`/api/admin/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers:
      body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    cache: 'no-store',
  });
  const data = await response.json();
  if (!response.ok)
    throw Error(data.error || 'Admin data is temporarily unavailable.');
  return data as T;
}
export function adminUpload<T>(
  path: string,
  body: FormData | Blob,
  onProgress: (percent: number) => void,
  options: { method?: 'POST' | 'PUT'; headers?: Record<string, string> } = {},
) {
  return new Promise<T>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(options.method || 'POST', `/api/admin/${path}`);
    for (const [name, value] of Object.entries(options.headers || {}))
      request.setRequestHeader(name, value);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable)
        onProgress(
          Math.min(100, Math.round((event.loaded / event.total) * 100)),
        );
    };
    request.onerror = () => reject(new Error('Upload connection failed.'));
    request.onabort = () => reject(new Error('Upload cancelled.'));
    request.onload = () => {
      let response: { error?: string } & T;
      try {
        response = JSON.parse(request.responseText) as { error?: string } & T;
      } catch {
        reject(new Error('Upload response was invalid.'));
        return;
      }
      if (request.status < 200 || request.status >= 300)
        reject(new Error(response.error || 'Upload failed.'));
      else resolve(response);
    };
    request.send(body);
  });
}
export function useAdminData<T>(path: string | null, refreshKey = '') {
  const [version, setVersion] = useState(0),
    [state, setState] = useState<{
      key: string;
      path: string | null;
      data?: T;
      error?: string;
    }>({
      key: '',
      path: null,
    });
  const key = `${path}:${version}:${refreshKey}`;
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    adminRequest<T>(path, undefined, controller.signal)
      .then((data) => setState({ key, path, data }))
      .catch((error) => {
        if (!controller.signal.aborted)
          setState({
            key,
            path,
            error:
              error instanceof Error
                ? error.message
                : 'Unable to load Admin data.',
          });
      });
    return () => controller.abort();
  }, [path, key]);
  return {
    data: state.path === path ? state.data : undefined,
    error: state.key === key ? state.error : undefined,
    loading: !!path && state.key !== key,
    reload: () => setVersion((v) => v + 1),
  };
}
export function useAdminMutation(reload: () => void) {
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  async function save(path: string, body: unknown) {
    setBusy(true);
    setNotice('');
    try {
      const result = await adminRequest<{ ref?: string }>(path, body);
      setNotice('Changes saved.');
      reload();
      return result;
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : 'Unable to save changes.',
      );
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { save, busy, notice };
}
