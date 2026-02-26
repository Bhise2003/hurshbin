// craco.config.js — fixes @zoom/meetingsdk/embedded webpack resolution in CRA

module.exports = {
  webpack: {
    configure: (webpackConfig) => {
      // Allow Zoom SDK's /embedded subpath export to resolve correctly
      webpackConfig.resolve = webpackConfig.resolve || {};
      webpackConfig.resolve.extensionAlias = {
        '.js': ['.js', '.ts'],
      };

      // Zoom SDK uses some Node.js built-ins — tell webpack to ignore them
      webpackConfig.resolve.fallback = {
        ...(webpackConfig.resolve.fallback || {}),
        crypto:   false,
        stream:   false,
        buffer:   false,
        process:  false,
        path:     false,
        fs:       false,
      };

      // Allow Zoom SDK's package exports field to be used
      webpackConfig.resolve.exportsFields = ['exports'];

      return webpackConfig;
    },
  },
};
