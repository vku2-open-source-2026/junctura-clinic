// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { createContext, useCallback, useContext, useEffect, useRef, useState, type DependencyList, type ReactNode } from "react";
import { ApiError } from "./api";
import type { OidcSettings } from "./auth";
import type { Me, Permission, Station, StationSettings } from "./types";
import { EmptyState, ErrorState, PermissionState, Skeleton } from "@junctura/health-ui";

export interface SessionValue {
  settings: OidcSettings; facility: string; expire: () => void; setCrumbs: (crumbs: string[]) => void;
  me: Me; can: (permission: Permission) => boolean; station: StationSettings; setStation: (value: StationSettings) => void;
  /** Working points of this commune (the first one is the main station) and the one this browser works at. */
  stations: Station[]; stationId: string; setStations: (value: Station[]) => void; setStationId: (id: string) => void;
}

const SessionContext = createContext<SessionValue | null>(null);
export const SessionProvider = SessionContext.Provider;
export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}

export type RemoteState<T> = { status: "loading" } | { status: "ready"; data: T } | { status: "error"; forbidden: boolean; notFound: boolean };

/** Loads data for a screen; a 401 ends the session, any other failure is shown with a retry. */
export function useRemote<T>(load: (signal: AbortSignal) => Promise<T>, deps: DependencyList) {
  const { expire } = useSession();
  const [state, setState] = useState<RemoteState<T>>({ status: "loading" });
  const [tick, setTick] = useState({ n: 0, silent: false });
  const lastTick = useRef(0);
  useEffect(() => {
    const silent = tick.n !== lastTick.current && tick.silent;
    lastTick.current = tick.n;
    const controller = new AbortController();
    if (!silent) setState({ status: "loading" });
    load(controller.signal).then(
      data => { if (!controller.signal.aborted) setState({ status: "ready", data }); },
      error => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) return expire();
        setState(current => (silent && current.status === "ready"
          ? current
          : { status: "error", forbidden: error instanceof ApiError && error.status === 403, notFound: error instanceof ApiError && error.status === 404 }));
      },
    );
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = useCallback(() => setTick(value => ({ n: value.n + 1, silent: false })), []);
  const refresh = useCallback(() => setTick(value => ({ n: value.n + 1, silent: true })), []);
  return { state, reload, refresh };
}

/** Skeleton while loading, an error with retry on failure, the content when ready. */
export function Remote<T>({ state, reload, children }: { state: RemoteState<T>; reload: () => void; children: (data: T) => ReactNode }) {
  if (state.status === "loading") return <Skeleton lines={5} />;
  if (state.status === "error") {
    if (state.forbidden) return <PermissionState>Vai trò của bạn không được xem dữ liệu này. Nhờ quản lý trạm kiểm tra lại phân quyền.</PermissionState>;
    if (state.notFound) return <EmptyState title="Không tìm thấy dữ liệu">Hồ sơ hoặc mục này không tồn tại trên máy chủ Clinic.</EmptyState>;
    return <ErrorState onRetry={reload}>Không tải được dữ liệu từ máy chủ Clinic. Kiểm tra kết nối rồi thử lại.</ErrorState>;
  }
  return <>{children(state.data)}</>;
}

export const NotFound = () => <EmptyState title="Không tìm thấy trang">Địa chỉ này không có trong Clinic. Dùng thanh điều hướng bên trái.</EmptyState>;
