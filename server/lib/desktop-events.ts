import "server-only"

import { EventEmitter } from "node:events"

import type { PublicHelpNotice } from "@/server/lib/human-help"
import type { FrameDto } from "@/server/lib/replay"
import type { SteerMessageDto } from "@/server/lib/steer"
import type { WorkerDto } from "@/server/lib/workers"
import type {
  AuditLogDto,
  DesktopRecordDto,
  SnapshotDto,
} from "@/server/routes/desktop/model"

export type DesktopStreamEvent =
  | { type: "audit"; desktopId: string; entry: AuditLogDto }
  | { type: "desktop"; desktopId: string; desktop: DesktopRecordDto }
  | { type: "snapshots"; desktopId: string; snapshots: SnapshotDto[] }
  | { type: "help"; desktopId: string; pending: PublicHelpNotice[] }
  | { type: "steer"; desktopId: string; messages: SteerMessageDto[] }
  | { type: "workers"; desktopId: string; workers: WorkerDto[] }
  | { type: "frame"; desktopId: string; frame: FrameDto }

const globalForEvents = globalThis as typeof globalThis & {
  __scorciDesktopEvents?: EventEmitter
}

function getBus(): EventEmitter {
  if (!globalForEvents.__scorciDesktopEvents) {
    const emitter = new EventEmitter()
    emitter.setMaxListeners(200)
    globalForEvents.__scorciDesktopEvents = emitter
  }
  return globalForEvents.__scorciDesktopEvents
}

function channelName(desktopId: string): string {
  return `desktop:${desktopId}`
}

export function emitDesktopEvent(event: DesktopStreamEvent): void {
  getBus().emit(channelName(event.desktopId), event)
}

export function subscribeDesktopEvents(
  desktopId: string,
  listener: (event: DesktopStreamEvent) => void
): () => void {
  const bus = getBus()
  const channel = channelName(desktopId)
  bus.on(channel, listener)
  return () => {
    bus.off(channel, listener)
  }
}
