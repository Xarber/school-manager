module.exports = function (api) {
  api.cache(true);
  // Expo's Metro resolver reads the same @/* paths as TypeScript.
  return { presets: ['babel-preset-expo'] };
};
