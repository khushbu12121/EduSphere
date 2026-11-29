'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type RequestOptions } from './api';

export const useApi = <T = any>(path: string, enabled = true) => useQuery({ queryKey: [path], queryFn: () => api<T>(path), enabled });

/** A write that refreshes server state afterwards, so the UI always reflects what the backend decided. */
export function useAction<V = void, T = any>(request: (vars: V) => [string, RequestOptions], onDone?: (data: T, vars: V) => void) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (vars: V) => api<T>(...request(vars)),
    onSuccess: async (data, vars) => { await queries.invalidateQueries(); onDone?.(data, vars); },
  });
}
