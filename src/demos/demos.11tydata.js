export default {
  section: "demos",
  eleventyComputed: {
    permalink(data) {
      const isIndex = data.page.filePathStem === "/demos/index";
      const isWip =
        !data.build?.isAlpha &&
        Array.isArray(data.site?.wipSections) &&
        data.site.wipSections.includes("demos");
      if (isWip && !isIndex) return false;
      return data.permalink;
    },
  },
};
