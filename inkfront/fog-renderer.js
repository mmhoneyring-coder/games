
(() => {
  'use strict';
 
  class FogRenderer {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
 
      const styledWidth = Number.parseFloat(canvas.style.width) || canvas.width;
      const styledHeight = Number.parseFloat(canvas.style.height) || canvas.height;
      this.worldWidth = options.worldWidth ?? styledWidth;
      this.worldHeight = options.worldHeight ?? styledHeight;
      this.renderScale = Math.max(0.25, Math.min(1, options.renderScale ?? 0.5));
 
      canvas.width = Math.max(1, Math.round(this.worldWidth * this.renderScale));
      canvas.height = Math.max(1, Math.round(this.worldHeight * this.renderScale));
      this.ctx = canvas.getContext('2d');
      this.scaleX = canvas.width / this.worldWidth;
      this.scaleY = canvas.height / this.worldHeight;
 
      this.visionClearRadius = options.visionClearRadius ?? options.visionRadius ?? 66;
      this.visionFadeRadius = options.visionFadeRadius ?? 95;
      this.homeClearRadius = options.homeClearRadius ?? options.homeRadius ?? 118;
      this.homeFadeRadius = options.homeFadeRadius ?? 156;
      this.bucketSize = options.bucketSize ?? 24;
      this.middleAlpha = options.middleAlpha ?? 0.68;
      this.activeMatchRadius = options.activeMatchRadius ?? 12;
      this.fogColor = options.fogColor ?? 'rgb(72, 76, 78)';
 
      this.middleStamp = this.createRevealStamp(this.visionClearRadius, this.visionFadeRadius, 1);
      this.brightStamp = this.createRevealStamp(this.visionClearRadius, this.visionFadeRadius, 1);
      this.homeStamp = this.createRevealStamp(this.homeClearRadius, this.homeFadeRadius, 1);
 
      this.middleMask = document.createElement('canvas');
      this.middleMask.width = canvas.width;
      this.middleMask.height = canvas.height;
      this.middleCtx = this.middleMask.getContext('2d');
 
      this.brightMask = document.createElement('canvas');
      this.brightMask.width = canvas.width;
      this.brightMask.height = canvas.height;
      this.brightCtx = this.brightMask.getContext('2d');
 
      this.inkBucketKeys = new Set();
      this.activeKeys = new Set();
      this.activeBuckets = new Map();
      this.explored = new Map();
      this.exploredIndex = new Map();
      this.bright = new Map();
    }
 
    createRevealStamp(clearRadius, fadeRadius, strength) {
      const radius = Math.ceil(fadeRadius);
      const size = radius * 2;
      const stamp = document.createElement('canvas');
      stamp.width = size;
      stamp.height = size;
      const ctx = stamp.getContext('2d');
      const gradient = ctx.createRadialGradient(
        radius, radius, Math.min(clearRadius, fadeRadius),
        radius, radius, fadeRadius
      );
      gradient.addColorStop(0, `rgba(0,0,0,${strength})`);
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, size, size);
      return { canvas: stamp, radius };
    }
 
    gridKey(point, size) {
      return `${Math.floor(point.x / size)},${Math.floor(point.y / size)}`;
    }
 
    drawStamp(ctx, point, stamp) {
      ctx.drawImage(stamp.canvas, point.x - stamp.radius, point.y - stamp.radius);
    }
 
    clearBacking(ctx, canvas) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
 
    addInk(points = []) {
      if (!points.length) return false;
      const ctx = this.middleCtx;
      ctx.setTransform(this.scaleX, 0, 0, this.scaleY, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      let changed = false;
 
      for (const point of points) {
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
        const key = this.gridKey(point, this.bucketSize);
        if (this.inkBucketKeys.has(key)) continue;
        this.inkBucketKeys.add(key);
        this.drawStamp(ctx, point, this.middleStamp);
        changed = true;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      return changed;
    }
 
    rebuildInk(points = []) {
      this.inkBucketKeys.clear();
      this.clearBacking(this.middleCtx, this.middleMask);
      return this.addInk(points);
    }
 
    addActiveToIndex(point) {
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
      const stableKey = point.key ?? `${point.x},${point.y}`;
      if (this.activeKeys.has(stableKey)) return false;
      this.activeKeys.add(stableKey);
      const bucketKey = this.gridKey(point, this.activeMatchRadius);
      if (!this.activeBuckets.has(bucketKey)) this.activeBuckets.set(bucketKey, []);
      this.activeBuckets.get(bucketKey).push(point);
      return true;
    }
 
    isConnected(point) {
      if (!point || !this.activeBuckets.size) return false;
      const size = this.activeMatchRadius;
      const radiusSq = size * size;
      const bx = Math.floor(point.x / size);
      const by = Math.floor(point.y / size);
 
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          const candidates = this.activeBuckets.get(`${bx + dx},${by + dy}`) ?? [];
          for (const active of candidates) {
            const px = active.x - point.x;
            const py = active.y - point.y;
            if (px * px + py * py <= radiusSq) return true;
          }
        }
      }
      return false;
    }
 
    markBright(point) {
      const key = this.gridKey(point, this.bucketSize);
      if (this.bright.has(key)) return false;
      this.bright.set(key, point);
      const ctx = this.brightCtx;
      ctx.setTransform(this.scaleX, 0, 0, this.scaleY, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      this.drawStamp(ctx, point, this.brightStamp);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      return true;
    }
 
    addActive(points = []) {
      if (!points.length) return false;
      let changed = false;
      const size = this.activeMatchRadius;
      const radiusSq = size * size;
 
      for (const point of points) {
        if (!this.addActiveToIndex(point)) continue;
        changed = true;
        const bx = Math.floor(point.x / size);
        const by = Math.floor(point.y / size);
        for (let dx = -1; dx <= 1; dx += 1) {
          for (let dy = -1; dy <= 1; dy += 1) {
            const candidates = this.exploredIndex.get(`${bx + dx},${by + dy}`) ?? [];
            for (const explored of candidates) {
              const px = explored.x - point.x;
              const py = explored.y - point.y;
              if (px * px + py * py <= radiusSq) {
                changed = this.markBright(explored) || changed;
              }
            }
          }
        }
      }
      return changed;
    }
 
    resetActive(points = []) {
      this.activeKeys.clear();
      this.activeBuckets.clear();
      for (const point of points) this.addActiveToIndex(point);
    }
 
    addExploredToIndex(point) {
      const key = this.gridKey(point, this.bucketSize);
      if (this.explored.has(key)) return false;
      this.explored.set(key, point);
      const indexKey = this.gridKey(point, this.activeMatchRadius);
      if (!this.exploredIndex.has(indexKey)) this.exploredIndex.set(indexKey, []);
      this.exploredIndex.get(indexKey).push(point);
      return true;
    }
 
    addExplored(points = []) {
      if (!points.length) return false;
      let changed = false;
      for (const point of points) {
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
        if (!this.addExploredToIndex(point)) continue;
        if (this.isConnected(point)) changed = this.markBright(point) || changed;
      }
      return changed;
    }
 
    resetExplored(points = []) {
      this.explored.clear();
      this.exploredIndex.clear();
      this.bright.clear();
      this.clearBacking(this.brightCtx, this.brightMask);
      for (const point of points) this.addExploredToIndex(point);
      for (const point of this.explored.values()) {
        if (this.isConnected(point)) this.markBright(point);
      }
    }
 
    rebuild(options = {}) {
      const {
        inkPoints = [],
        activePoints = [],
        exploredPoints = []
      } = options;
      this.rebuildInk(inkPoints);
      this.resetActive(activePoints);
      this.resetExplored(exploredPoints);
    }
 
    render(options = {}) {
      const { homePoint = null, unitPoints = [] } = options;
      const ctx = this.ctx;
 
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
 
      ctx.setTransform(this.scaleX, 0, 0, this.scaleY, 0, 0);
      ctx.fillStyle = this.fogColor;
      ctx.fillRect(0, 0, this.worldWidth, this.worldHeight);
 
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(this.middleMask, 0, 0);
 
      ctx.setTransform(this.scaleX, 0, 0, this.scaleY, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = this.middleAlpha;
      ctx.fillStyle = this.fogColor;
      ctx.fillRect(0, 0, this.worldWidth, this.worldHeight);
      ctx.globalAlpha = 1;
 
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(this.brightMask, 0, 0);
 
      ctx.setTransform(this.scaleX, 0, 0, this.scaleY, 0, 0);
      for (const point of unitPoints) {
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
        this.drawStamp(ctx, point, this.brightStamp);
      }
      if (homePoint) this.drawStamp(ctx, homePoint, this.homeStamp);
 
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }
 
  window.FogRenderer = FogRenderer;
})();
