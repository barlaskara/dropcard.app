import { describe, expect, it } from "vitest";
import { API_ENDPOINTS, buildOpenApiDocument } from "../index";

describe("OpenAPI document generation", () => {
  it("generates a valid OpenAPI 3.1.0 specification covering all registered endpoints", () => {
    const doc = buildOpenApiDocument() as {
      openapi: string;
      paths: Record<string, Record<string, { responses: Record<string, unknown> }>>;
      components: { securitySchemes: Record<string, unknown> };
    };

    expect(doc.openapi).toBe("3.1.0");
    expect(API_ENDPOINTS).toHaveLength(106);
    expect(Object.keys(doc.paths)).toHaveLength(106);

    expect(doc.components.securitySchemes).toHaveProperty("bearerAuth");
    expect(doc.components.securitySchemes).toHaveProperty("deviceSessionHeader");
    expect(doc.components.securitySchemes).toHaveProperty("deviceSessionCookie");

    for (const ep of API_ENDPOINTS) {
      const pathEntry = doc.paths[ep.path];
      expect(pathEntry).toBeDefined();
      const op = pathEntry?.[ep.method];
      expect(op).toBeDefined();
      expect(op?.responses["200"]).toBeDefined();
    }
  });
});
