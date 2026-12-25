// @carbon/icons ships plain JavaScript. Import one file per icon: "@carbon/icons/es/add/16.js".
declare module "@carbon/icons/es/*" {
  const icon: import("./icon.directive").CarbonIcon;
  export default icon;
}
