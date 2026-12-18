export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { installVncUpgradeHook } =
      await import("./server/lib/desktop-vnc/install")
    installVncUpgradeHook()
    const { startDesktopMaintenance } =
      await import("./server/lib/desktop-maintenance")
    startDesktopMaintenance()
  }
}
