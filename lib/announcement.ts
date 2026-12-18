export const ANNOUNCEMENT_STORAGE_KEY = "scorci.announcement.no-airdrop"

export const ANNOUNCEMENT_DISMISS_ATTR = "data-scorci-announce"

/** Runs before the marketing shell paints so a dismissed bar does not flash. */
export const announcementBootScript = `try{if(localStorage.getItem(${JSON.stringify(ANNOUNCEMENT_STORAGE_KEY)})==="1")document.documentElement.setAttribute(${JSON.stringify(ANNOUNCEMENT_DISMISS_ATTR)},"off")}catch(e){}`
