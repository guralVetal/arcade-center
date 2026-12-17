import axios, { AxiosError, AxiosRequestConfig } from "axios";
import { UpstreamError } from "../http-errors.js";

export async function call<T>(config: AxiosRequestConfig, label: string): Promise<T> {
  try {
    const r = await axios.request<T>({ timeout: 10_000, ...config });
    return r.data;
  } catch (err) {
    const e = err as AxiosError;
    throw new UpstreamError(`${label} failed: ${e.message}`, { status: e.response?.status });
  }
}
