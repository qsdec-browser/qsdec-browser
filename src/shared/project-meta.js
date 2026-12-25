(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.QSDECProject = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const REPO_SLUG = 'qsdec-browser/qsdec-browser';
  const GITHUB_URL = 'https://github.com/' + REPO_SLUG;
  const API_URL = 'https://api.github.com/repos/' + REPO_SLUG;
  return {
    REPO_SLUG,
    GITHUB_URL,
    API_URL,
    RELEASES_URL: GITHUB_URL + '/releases',
    TRUSTED_FEED: API_URL + '/releases/latest',
    TRUSTED_RELEASES_PAGE: GITHUB_URL + '/releases',
    TRUSTED_DOWNLOAD_PREFIX: GITHUB_URL + '/releases/download/',
  };
});
