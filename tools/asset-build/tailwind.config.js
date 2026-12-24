/** Offline Tailwind build (no CDN). Scans the real UI sources: the static
    HTML and the JS, where classes are put together in template strings. */
module.exports = {
  darkMode: 'class',
  content: [
    '../../assets/ui/index.html',
    '../../assets/ui/js/**/*.js',
  ],
  theme: {
    extend: {},
  },
  plugins: [],
};
