// Window placement helpers for Prodi: which display is next, where a window lands on it, and whether a saved window
// position is still on a screen that exists. Pure functions (no Electron calls), so they can be tested with made up displays.
'use strict';

const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));

// Displays in reading order (left to right, then top to bottom), so "next" is predictable.
function sortDisplays(displays) {
  return [...displays].sort((a, b) => (a.bounds.x - b.bounds.x) || (a.bounds.y - b.bounds.y));
}

function displayIndex(displays, id) {
  return sortDisplays(displays).findIndex((display) => display.id === id);
}

// The display after the given one, wrapping around. With one display it returns that display.
function nextDisplay(displays, currentId) {
  const sorted = sortDisplays(displays);
  if (!sorted.length) return null;
  const at = sorted.findIndex((display) => display.id === currentId);
  return sorted[(at + 1) % sorted.length];
}

function overlapArea(a, b) {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? { w, h } : { w: 0, h: 0 };
}

// True when enough of the window is on some display for the person to see it and grab its top bar.
function isReachable(bounds, displays, minW = 160, minH = 60) {
  if (!bounds || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.y)) return false;
  return displays.some((display) => {
    const o = overlapArea(bounds, display.workArea);
    return o.w >= Math.min(minW, bounds.width) && o.h >= Math.min(minH, bounds.height);
  });
}

// Keep a size no bigger than the display's work area, and the position inside it.
function fitToWorkArea(bounds, workArea) {
  const width = Math.min(bounds.width, workArea.width);
  const height = Math.min(bounds.height, workArea.height);
  return {
    x: clamp(bounds.x, workArea.x, workArea.x + workArea.width - width),
    y: clamp(bounds.y, workArea.y, workArea.y + workArea.height - height),
    width,
    height
  };
}

// Centered in a work area (used when a window was lost off screen).
function centerIn(bounds, workArea) {
  const width = Math.min(bounds.width, workArea.width);
  const height = Math.min(bounds.height, workArea.height);
  return {
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + (workArea.height - height) / 2),
    width,
    height
  };
}

// The same relative spot on another display (a window in the top left stays in the top left), never bigger than it.
function moveBoundsToDisplay(bounds, fromWorkArea, toWorkArea) {
  const relX = fromWorkArea.width > bounds.width ? (bounds.x - fromWorkArea.x) / (fromWorkArea.width - bounds.width) : 0.5;
  const relY = fromWorkArea.height > bounds.height ? (bounds.y - fromWorkArea.y) / (fromWorkArea.height - bounds.height) : 0.5;
  const width = Math.min(bounds.width, toWorkArea.width);
  const height = Math.min(bounds.height, toWorkArea.height);
  return {
    x: Math.round(toWorkArea.x + clamp(relX, 0, 1) * (toWorkArea.width - width)),
    y: Math.round(toWorkArea.y + clamp(relY, 0, 1) * (toWorkArea.height - height)),
    width,
    height
  };
}

// Where to put a window that is picked up by its top bar (dragged out of full screen or out of a maximized state): the
// cursor keeps its relative place along the top edge.
function bounds_under_cursor(size, cursor, relX = 0.5, grabY = 20) {
  return { x: Math.round(cursor.x - size.width * clamp(relX, 0, 1)), y: Math.round(cursor.y - grabY), width: size.width, height: size.height };
}

module.exports = { sortDisplays, displayIndex, nextDisplay, isReachable, fitToWorkArea, centerIn, moveBoundsToDisplay, bounds_under_cursor, clamp };
