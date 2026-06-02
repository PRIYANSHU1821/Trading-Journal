export const APP_EVENT_NEW_TRADE = "app:new-trade";
export const APP_EVENT_FOCUS_TRADE_SEARCH = "app:focus-trade-search";
export const APP_EVENT_OPEN_RECENT_JOURNAL = "app:open-recent-journal";

export function dispatchAppEvent(name: string): void {
  window.dispatchEvent(new CustomEvent(name));
}
