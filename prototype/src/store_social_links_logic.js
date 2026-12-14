"use strict";
/* Social pages and site of a real shop (RD Engenharia, 14/12): only https links to the network each label says, so a data
   entry can never send the visitor somewhere else. Pure, no DOM. */

var SOCIAL_LINK_KINDS = [
  { kind: "facebook", label: "Facebook", hostPattern: /^https:\/\/(www\.)?facebook\.com\/[^\s"'<>]+$/ },
  { kind: "instagram", label: "Instagram", hostPattern: /^https:\/\/(www\.)?instagram\.com\/[^\s"'<>]+$/ },
  { kind: "site", label: "Site", hostPattern: /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[^\s"'<>]*)?$/ }
];

/* The valid links, in a fixed order; a missing or wrong one is simply left out. */
function buildStoreSocialLinks(business) {
  var socialLinks = business && business.socialLinks;
  if (!socialLinks || typeof socialLinks !== "object") { return { code: "ERROR_NO_SOCIAL_LINKS", links: [] }; }
  var validLinks = SOCIAL_LINK_KINDS.filter(function (linkKind) {
    return typeof socialLinks[linkKind.kind] === "string" && linkKind.hostPattern.test(socialLinks[linkKind.kind]);
  }).map(function (linkKind) { return { kind: linkKind.kind, label: linkKind.label, linkUrl: socialLinks[linkKind.kind] }; });
  return { code: validLinks.length ? "SUCCESS_SOCIAL_LINKS_BUILT" : "ERROR_NO_SOCIAL_LINKS", links: validLinks };
}

if (typeof module !== "undefined" && module.exports) { module.exports = { buildStoreSocialLinks: buildStoreSocialLinks }; }
