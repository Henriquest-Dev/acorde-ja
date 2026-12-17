// Lê app.json e, só para builds web publicadas numa subpasta (GitHub Pages),
// define o caminho base com EXPO_WEB_BASE_URL (ex.: /acorde-ja).
module.exports = ({ config }) => {
  const base = (process.env.EXPO_WEB_BASE_URL || '').replace(/\/+$/, '');
  if (!base) return config;
  return { ...config, experiments: { ...config.experiments, baseUrl: base } };
};
