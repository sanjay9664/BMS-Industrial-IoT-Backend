"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getParam = getParam;
function getParam(req, key) {
    const val = req.params[key];
    return Array.isArray(val) ? val[0] : String(val ?? '');
}
