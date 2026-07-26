export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: true },
  app: {
    head: {
      title: "Backrooms Transit Archive",
      meta: [
        {
          name: "description",
          content: "An archival star chart for navigating documented Backrooms transitions.",
        },
        { name: "theme-color", content: "#070b0c" },
      ],
    },
  },
  ssr: false,
  css: ["@fontsource-variable/azeret-mono", "~/assets/css/main.css"],
  nitro: {
    preset: "static",
  },
  typescript: {
    strict: true,
    typeCheck: true,
  },
});
