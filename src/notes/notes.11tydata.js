export default {
  section: "notes",
  eleventyComputed: {
    permalink(data) {
      const isIndex = data.page.filePathStem === "/notes/index";
      const isWip =
        !data.build?.isAlpha &&
        Array.isArray(data.site?.wipSections) &&
        data.site.wipSections.includes("notes");
      if (isWip && !isIndex) return false;
      return data.permalink;
    },
  },
};
