import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { HtmlBasePlugin } from "@11ty/eleventy";
import yaml from "js-yaml";
import katex from "katex";

/**
 * Register inline ($...$) and block ($$...$$) LaTeX rules on markdown-it
 * so subscripts (_) and asterisks (*) inside math are never mangled by Markdown.
 */
function registerKatexMarkdown(md) {
  // Inline math: $...$
  md.inline.ruler.after("escape", "math_inline", (state, silent) => {
    if (state.src[state.pos] !== "$") return false;
    // Ignore $$ (handled by block or display inline) and escaped \$
    if (state.src[state.pos + 1] === "$") return false;

    const start = state.pos + 1;
    // Require non-space right after opening $
    if (start >= state.posMax || /\s/.test(state.src[start])) return false;

    let match = start;
    while ((match = state.src.indexOf("$", match)) !== -1) {
      // Skip escaped \$
      let backslashes = 0;
      let p = match - 1;
      while (p >= start && state.src[p] === "\\") {
        backslashes++;
        p--;
      }
      if (backslashes % 2 === 0) break;
      match++;
    }

    if (match === -1 || match === start) return false;
    // Require non-space right before closing $
    if (/\s/.test(state.src[match - 1])) return false;

    if (!silent) {
      const token = state.push("math_inline", "math", 0);
      token.markup = "$";
      token.content = state.src.slice(start, match);
    }
    state.pos = match + 1;
    return true;
  });

  // Display math: $$...$$ (both single-line and multi-line blocks)
  md.block.ruler.after(
    "blockquote",
    "math_block",
    (state, startLine, endLine, silent) => {
      let pos = state.bMarks[startLine] + state.tShift[startLine];
      let max = state.eMarks[startLine];

      if (pos + 2 > max || state.src.slice(pos, pos + 2) !== "$$") return false;
      pos += 2;
      let firstLine = state.src.slice(pos, max);

      if (silent) return true;

      let foundSingleLine = false;
      if (firstLine.trim().endsWith("$$") && firstLine.trim().length >= 2) {
        const trimmed = firstLine.trim();
        // Handle $$ expr $$ on a single line (when trimmed !== "$$" or pos had content)
        if (trimmed.length > 2 || firstLine.indexOf("$$") !== -1) {
          firstLine = trimmed.slice(0, -2);
          foundSingleLine = true;
        }
      }

      let nextLine = startLine;
      let lastLine = "";
      if (!foundSingleLine) {
        while (++nextLine < endLine) {
          pos = state.bMarks[nextLine] + state.tShift[nextLine];
          max = state.eMarks[nextLine];
          const lineText = state.src.slice(pos, max);
          if (lineText.trim().endsWith("$$")) {
            lastLine = lineText.slice(0, lineText.lastIndexOf("$$"));
            break;
          }
        }
      }

      state.line = nextLine + 1;
      const token = state.push("math_block", "math", 0);
      token.block = true;
      token.markup = "$$";
      if (foundSingleLine) {
        token.content = firstLine.trim();
      } else {
        const middle = state.getLines(startLine + 1, nextLine, state.tShift[startLine], true);
        token.content = (
          (firstLine.trim() ? firstLine + "\n" : "") +
          middle +
          lastLine
        ).trim();
      }
      token.map = [startLine, state.line];
      return true;
    },
    { alt: ["paragraph", "reference", "blockquote", "list"] }
  );

  md.renderer.rules.math_inline = (tokens, idx) =>
    katex.renderToString(tokens[idx].content, {
      displayMode: false,
      throwOnError: false,
    });

  md.renderer.rules.math_block = (tokens, idx) =>
    `<div class="math-display">${katex.renderToString(tokens[idx].content, {
      displayMode: true,
      throwOnError: false,
    })}</div>\n`;
}

function readSiteConfig() {
  const siteYamlPath = path.resolve("src/_data/site.yaml");
  if (!existsSync(siteYamlPath)) return { pathPrefix: "/" };
  return yaml.load(readFileSync(siteYamlPath, "utf8")) || { pathPrefix: "/" };
}

export default function (eleventyConfig) {
  const siteConfig = readSiteConfig();
  const siteMode = process.env.SITE_MODE === "alpha" ? "alpha" : "production";
  const isAlpha = siteMode === "alpha";
  const defaultPrefix = isAlpha
    ? siteConfig.alphaPrefix || "/alpha-version/"
    : siteConfig.pathPrefix || "/";
  const rawPrefix = process.env.PATH_PREFIX || defaultPrefix;
  const normalizedPrefix =
    rawPrefix === "/"
      ? "/"
      : `/${rawPrefix.replace(/^\/+|\/+$/g, "")}/`;

  const subDir = normalizedPrefix === "/" ? "" : normalizedPrefix.replace(/^\/+|\/+$/g, "");
  const outputDir = subDir ? path.posix.join("_site", subDir) : "_site";

  // Expose active build mode and prefix to templates and computed data
  eleventyConfig.addGlobalData("build", {
    mode: siteMode,
    isAlpha,
    pathPrefix: normalizedPrefix,
  });

  // Enable YAML files in src/_data/
  eleventyConfig.addDataExtension("yaml,yml", (contents) => yaml.load(contents));

  // Automatically rewrite internal links/assets when deployed under a subpath (e.g. /alpha-version/)
  eleventyConfig.addPlugin(HtmlBasePlugin);

  // Build-time LaTeX math via KaTeX (zero client-side JS needed for equations)
  eleventyConfig.amendLibrary("md", (md) => {
    registerKatexMarkdown(md);
  });

  // Also provide a Nunjucks filter for inline math inside YAML strings if ever desired
  eleventyConfig.addFilter("katexInline", (str) =>
    katex.renderToString(String(str), { displayMode: false, throwOnError: false })
  );

  eleventyConfig.addFilter("readableDate", (dateObj) => {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    return d.toISOString().slice(0, 10);
  });

  eleventyConfig.addFilter("jsonLd", (obj) =>
    JSON.stringify(obj, null, 2).replace(/<\//g, "<\\/")
  );

  eleventyConfig.addFilter("personJsonLd", (site) => {
    const sameAs = [
      ...(site.social || []).map((s) => s.url),
      ...(site.extraSameAs || []),
    ].filter(Boolean);

    const person = {
      "@type": "Person",
      "@id": `${site.domain}/#person`,
      name: site.title,
      url: `${site.domain}/`,
      image: `${site.domain}${site.ogImage || "/assets/images/profile.jpg"}`,
      jobTitle: site.subtitle,
      description: site.description,
      knowsAbout: site.knowsAbout || [],
      sameAs,
    };

    const website = {
      "@type": "WebSite",
      "@id": `${site.domain}/#website`,
      url: `${site.domain}/`,
      name: `${site.title} — ${site.subtitle}`,
      description: site.description,
      author: { "@id": `${site.domain}/#person` },
    };

    return JSON.stringify(
      { "@context": "https://schema.org", "@graph": [website, person] },
      null,
      2
    ).replace(/<\//g, "<\\/");
  });

  eleventyConfig.addFilter("publicationsJsonLd", (publications, site) => {
    const items = (publications || []).map((pub) => {
      const authors = String(pub.authors || "")
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean)
        .map((name) =>
          name === site.title
            ? { "@type": "Person", "@id": `${site.domain}/#person`, name }
            : { "@type": "Person", name }
        );

      const entry = {
        "@type": "ScholarlyArticle",
        headline: pub.title,
        author: authors,
        datePublished: pub.year ? String(pub.year) : undefined,
        isPartOf: pub.venue
          ? { "@type": "Periodical", name: pub.venue }
          : undefined,
        sameAs: pub.doi ? String(pub.doi).trim() : undefined,
        url: pub.pdf ? `${site.domain}${pub.pdf}` : pub.doi ? String(pub.doi).trim() : undefined,
        description: Array.isArray(pub.summary) ? pub.summary.join(" ").trim() : undefined,
      };
      return entry;
    });

    return JSON.stringify(
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: `Publications | ${site.title}`,
        url: `${site.domain}/publications/`,
        about: { "@id": `${site.domain}/#person` },
        mainEntity: items,
      },
      null,
      2
    ).replace(/<\//g, "<\\/");
  });

  // Static assets passthrough
  eleventyConfig.addPassthroughCopy("src/assets");
  eleventyConfig.addPassthroughCopy({
    "node_modules/katex/dist/katex.min.css": "assets/vendor/katex/katex.min.css",
    "node_modules/katex/dist/fonts": "assets/vendor/katex/fonts",
    "node_modules/@oddbird/popover-polyfill/dist/popover.min.js":
      "assets/vendor/popover.min.js",
  });

  // Notes collection sorted newest-first
  eleventyConfig.addCollection("notes", (collectionApi) =>
    collectionApi
      .getFilteredByGlob("src/notes/*.md")
      .sort((a, b) => b.date - a.date)
  );

  // Demos collection
  eleventyConfig.addCollection("demos", (collectionApi) =>
    collectionApi.getFilteredByGlob("src/demos/*.md")
  );

  return {
    pathPrefix: normalizedPrefix,
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
    dir: {
      input: "src",
      includes: "_includes",
      data: "_data",
      output: outputDir,
    },
  };
}
