import { createApiClient, type HttpQueryParams, type HttpTransport } from "@dropnote/app-core";
import { apiGet, apiPost } from "~/utils/api";

const webTransport: HttpTransport = {
  get<T>(path: string, query?: HttpQueryParams): Promise<T> {
    return apiGet<T>(path, query);
  },
  post<T>(path: string, body?: Record<string, unknown>): Promise<T> {
    return apiPost<T>(path, body);
  },
};

export const apiClient = createApiClient({
  transport: webTransport,
  baseUrl: "",
});
