import { describe, expect, it } from "vitest";
import { extractInternalLinks, extractReadableText, validatePublicWebPageUrl } from "./publicWebPage.js";

describe("public web page extraction", () => {
  it("allows public HTTPS URLs", () => {
    expect(validatePublicWebPageUrl("https://example.com/about").toString()).toBe("https://example.com/about");
  });

  it.each([
    "http://example.com",
    "https://127.0.0.1/",
    "https://localhost/",
    "https://service.internal/",
    "https://user:pass@example.com/",
    "https://example.com:8443/",
  ])("rejects unsafe or unsupported URLs: %s", value => {
    expect(() => validatePublicWebPageUrl(value)).toThrow();
  });

  it("extracts readable page text while discarding scripts and navigation", () => {
    const text = extractReadableText('<html><head><title>Tienda</title><meta name="description" content="Ropa artesanal"></head><body><nav>Menú</nav><main><h1>Acerca de</h1><p>Abierto de lunes a viernes &amp; sábados.</p><script>no incluir</script></main></body></html>');
    expect(text).toContain("Tienda");
    expect(text).toContain("Ropa artesanal");
    expect(text).toContain("Abierto de lunes a viernes & sábados.");
    expect(text).not.toContain("Menú");
    expect(text).not.toContain("no incluir");
  });

  it("normalizes pasted plain text", () => {
    expect(extractReadableText("  horario   de atención\n lunes  ", "text/plain")).toBe("horario de atención lunes");
  });

  it("extracts same-site page links and ignores external or asset links", () => {
    const links = extractInternalLinks(
      '<a href="/view/negocio/curso-estaturaxpert">Curso</a><a href="https://otro.example/curso">Externo</a><a href="/img/foto.jpg">Foto</a><a href="#arriba">Arriba</a><a href="/view/negocio/curso-estaturaxpert#comprar">Repetido</a>',
      "https://sites.google.com/view/negocio",
    );
    expect(links).toEqual(["https://sites.google.com/view/negocio/curso-estaturaxpert"]);
  });

  it("prioritizes product-like subpages without dropping normal pages", () => {
    const links = extractInternalLinks(
      '<a href="/acerca">Acerca</a><a href="/cursos/programa-principal">Programa</a><a href="/contacto">Contacto</a>',
      "https://example.com",
    );
    expect(links).toHaveLength(3);
    expect(links).toContain("https://example.com/cursos/programa-principal");
  });
});
