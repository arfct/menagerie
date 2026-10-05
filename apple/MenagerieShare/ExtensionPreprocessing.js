// Runs inside the Safari page before the share sheet opens. Reads what the
// server could not fetch itself (a page behind a login or a bot wall): the
// JSON-LD blocks, the Open Graph tags, the title. The share extension sends
// the JSON-LD as hint.body of the resolve call.
var MenagerieShare = function () {};

MenagerieShare.prototype = {
  run: function (args) {
    var jsonld = [];
    var scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (var i = 0; i < scripts.length; i++) {
      if (scripts[i].textContent) jsonld.push(scripts[i].textContent);
    }
    var og = {};
    var metas = document.querySelectorAll('meta[property^="og:"]');
    for (var j = 0; j < metas.length; j++) {
      var property = metas[j].getAttribute("property");
      var content = metas[j].getAttribute("content");
      if (property && content && !og[property]) og[property] = content;
    }
    args.completionFunction({
      title: document.title,
      url: window.location.href,
      jsonld: jsonld,
      og: og
    });
  }
};

// Safari looks for a global of exactly this name.
var ExtensionPreprocessingJS = new MenagerieShare();
