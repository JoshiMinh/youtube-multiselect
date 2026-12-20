// Build the page runtime directly so WXT tracks its dependencies and dev reloads.
export default defineUnlistedScript(async () => {
  const { default: runPolymer } = await import('../src/polymer/core.js');
  runPolymer();
});
