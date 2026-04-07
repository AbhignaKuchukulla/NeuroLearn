/**
 * Upload / Learn pages: show preview of selected file (name, size, and for TXT a text preview).
 * Supports both #file + #file-preview (upload) and #learn-file + #learn-file-preview (learn).
 */
(function () {
  "use strict";

  function formatSize(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  function setupFilePreview(fileInputId, previewId) {
    var fileInput = document.getElementById(fileInputId);
    var preview = document.getElementById(previewId);
    if (!fileInput || !preview) return;

    var previewName = preview.querySelector(".file-preview-name");
    var previewSize = preview.querySelector(".file-preview-size");
    var previewContent = preview.querySelector(".file-preview-content");
    if (!previewName || !previewSize || !previewContent) return;

    fileInput.addEventListener("change", function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) {
        preview.setAttribute("hidden", "");
        previewContent.setAttribute("hidden", "");
        previewContent.textContent = "";
        return;
      }

      preview.removeAttribute("hidden");
      previewName.textContent = file.name;
      previewSize.textContent = formatSize(file.size);

      var isTxt = file.name.toLowerCase().endsWith(".txt") || (file.type && file.type.indexOf("text") === 0);
      if (isTxt) {
        previewContent.removeAttribute("hidden");
        previewContent.textContent = "Loading…";
        var reader = new FileReader();
        reader.onload = function () {
          var text = reader.result || "";
          var maxLen = 1500;
          var previewText = text.length > maxLen ? text.slice(0, maxLen) + "\n…" : text;
          previewContent.textContent = previewText;
        };
        reader.onerror = function () {
          previewContent.textContent = "Could not read file.";
        };
        reader.readAsText(file.slice(0, 50000), "UTF-8");
      } else {
        previewContent.setAttribute("hidden", "");
        previewContent.textContent = "";
      }
    });
  }

  function init() {
    setupFilePreview("file", "file-preview");
    setupFilePreview("learn-file", "learn-file-preview");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
