(function () {
  var mode = '__REELCIPE_MODE__';
  var desc = document.querySelector('.desc');
  var expand = desc && desc.parentElement.querySelector('button[aria-expanded="false"]');
  if (mode === 'caption') {
    var cleanup = document.getElementById('reelcipe-slide-cleanup');
    if (cleanup) cleanup.remove();
    if (!desc) return '';
    if (expand) { expand.click(); return ''; }
    return desc.innerText.trim().slice(0, 20000);
  }
  if (mode === 'next' || mode === 'previous') {
    var button = document.querySelector('button[aria-label="' + (mode === 'next' ? 'Next image' : 'Previous image') + '"]');
    if (button && !button.disabled) { button.click(); return true; }
    var target = Number('__REELCIPE_INDEX__');
    if (!Number.isInteger(target) || target < 0 || target >= document.querySelectorAll('img[alt="img"]').length) return false;
    window.postMessage({type:'navigateTo',value:target,'x-tiktok-player':true}, 'https://www.tiktok.com'); return true;
  }
  if (mode === 'prepare' && !document.getElementById('reelcipe-slide-cleanup')) {
    var style = document.createElement('style'); style.id = 'reelcipe-slide-cleanup';
    style.textContent = 'body a, body button, body svg, .desc { visibility: hidden !important; }';
    document.head.appendChild(style);
  }
  var best = null;
  var images = Array.from(document.querySelectorAll('img[alt="img"]'));
  images.forEach(function (image, index) {
    if (!image.complete || !image.naturalWidth) return;
    var rect = image.getBoundingClientRect();
    var full = rect.width > 0 && Math.abs(rect.left) < 1 && Math.abs(rect.right - innerWidth) < 1;
    if (getComputedStyle(image).objectFit === 'contain') {
      var scale = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
      var width = image.naturalWidth * scale, height = image.naturalHeight * scale;
      rect = { left: rect.left + (rect.width - width) / 2, top: rect.top + (rect.height - height) / 2, right: rect.left + (rect.width + width) / 2, bottom: rect.top + (rect.height + height) / 2 };
    }
    var left = Math.max(0, rect.left), top = Math.max(0, rect.top);
    var right = Math.min(innerWidth, rect.right), bottom = Math.min(innerHeight, rect.bottom);
    var area = Math.max(0, right - left) * Math.max(0, bottom - top);
    if (area > 0 && (!best || area > best.area)) best = {left:left, top:top, right:right, bottom:bottom, area:area, index:index + 1, ready:full && image.naturalWidth > 1 && image.naturalHeight > 1};
  });
  // The public player sometimes answers with its "Watch now" app card instead of the post.
  // That card holds no caption and no slide, so say so instead of waiting out the read budget.
  var blocked = !desc && !best && /watch this video on tiktok|experience faster loading/i.test(document.body ? document.body.innerText : '');
  return JSON.stringify({caption:!!desc, image:best, count:images.length, next:!!best && best.index < images.length, width:innerWidth, height:innerHeight, blocked:blocked});
})()
