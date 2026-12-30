/* Chromium 86 baseline polyfills for the standalone Windows 7 package. */
(function (root) {
  'use strict';
  function define(object, key, value) {
    if (!object || object[key] !== undefined) return;
    try { Object.defineProperty(object, key, { value: value, writable: true, configurable: true }); }
    catch (error) { object[key] = value; }
  }
  define(Object, 'hasOwn', function (object, key) {
    return Object.prototype.hasOwnProperty.call(Object(object), key);
  });
  define(Array.prototype, 'at', function (index) {
    var length = this.length >>> 0;
    var relative = Number(index) || 0;
    var integer = relative < 0 ? Math.ceil(relative) : Math.floor(relative);
    return integer < 0 ? this[length + integer] : this[integer];
  });
  define(Array.prototype, 'findLast', function (predicate, thisArg) {
    for (var index = this.length - 1; index >= 0; index--) {
      if (predicate.call(thisArg, this[index], index, this)) return this[index];
    }
    return undefined;
  });
  define(Array.prototype, 'findLastIndex', function (predicate, thisArg) {
    for (var index = this.length - 1; index >= 0; index--) {
      if (predicate.call(thisArg, this[index], index, this)) return index;
    }
    return -1;
  });
  define(String.prototype, 'replaceAll', function (search, replacement) {
    if (search instanceof RegExp) {
      if (!search.global) throw new TypeError('replaceAll must be called with a global RegExp');
      return this.replace(search, replacement);
    }
    return String(this).split(String(search)).join(String(replacement));
  });
  if (root.crypto && typeof root.crypto.randomUUID !== 'function' && typeof root.crypto.getRandomValues === 'function') {
    var randomUUID = function () {
      var bytes = new Uint8Array(16);
      root.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;
      var hex = '';
      for (var i = 0; i < bytes.length; i++) hex += (bytes[i] + 256).toString(16).slice(1);
      return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
    };
    try { Object.defineProperty(root.crypto, 'randomUUID', { value: randomUUID, configurable: true }); }
    catch (error) { try { root.crypto.randomUUID = randomUUID; } catch (ignored) {} }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
