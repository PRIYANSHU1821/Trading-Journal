import { create } from "zustand";
import type { CreateTradeInput, Trade, TradeSummary, UpdateTradeInput } from "@shared/trade";

interface TradesState {
  trades: Trade[];
  summary: TradeSummary | null;
  loading: boolean;
  refresh: () => Promise<void>;
  addTrade: (payload: CreateTradeInput) => Promise<void>;
  updateTrade: (payload: UpdateTradeInput) => Promise<void>;
  deleteTrades: (ids: number[]) => Promise<void>;
}

export const useTradesStore = create<TradesState>((set) => ({
  trades: [],
  summary: null,
  loading: false,
  async refresh() {
    set({ loading: true });
    try {
      const [trades, summary] = await Promise.all([window.tradelog.listTrades(), window.tradelog.getSummary()]);
      set({ trades, summary, loading: false });
    } catch (error) {
      set({ loading: false });
      console.error("[TradesStore] refresh failed:", error);
    }
  },
  async addTrade(payload) {
    set({ loading: true });
    try {
      await window.tradelog.createTrade(payload);
      const [trades, summary] = await Promise.all([window.tradelog.listTrades(), window.tradelog.getSummary()]);
      set({ trades, summary, loading: false });
    } catch (error) {
      set({ loading: false });
      console.error("[TradesStore] addTrade failed:", error);
      throw error;
    }
  },
  async updateTrade(payload) {
    set({ loading: true });
    try {
      await window.tradelog.updateTrade(payload);
      const [trades, summary] = await Promise.all([window.tradelog.listTrades(), window.tradelog.getSummary()]);
      set({ trades, summary, loading: false });
    } catch (error) {
      set({ loading: false });
      console.error("[TradesStore] updateTrade failed:", error);
      throw error;
    }
  },
  async deleteTrades(ids) {
    set({ loading: true });
    try {
      await window.tradelog.deleteTrades(ids);
      const [trades, summary] = await Promise.all([window.tradelog.listTrades(), window.tradelog.getSummary()]);
      set({ trades, summary, loading: false });
    } catch (error) {
      set({ loading: false });
      console.error("[TradesStore] deleteTrades failed:", error);
      throw error;
    }
  }
}));
