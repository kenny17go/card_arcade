// kaya-main/packages/goboard/src/handicap.ts
function getHandicapStones(boardSize, handicap) {
  if (handicap < 2 || handicap > 9) return [];
  if (boardSize < 7) return [];
  let corner;
  let middle;
  if (boardSize === 19) {
    corner = 3;
    middle = 9;
  } else if (boardSize === 13) {
    corner = 3;
    middle = 6;
  } else if (boardSize === 9) {
    corner = 2;
    middle = 4;
  } else {
    corner = boardSize >= 13 ? 3 : 2;
    middle = Math.floor(boardSize / 2);
  }
  const positions = [
    [boardSize - 1 - corner, corner],
    // 0: top-right (ne)
    [corner, boardSize - 1 - corner],
    // 1: bottom-left (sw)
    [boardSize - 1 - corner, boardSize - 1 - corner],
    // 2: bottom-right (se)
    [corner, corner],
    // 3: top-left (nw)
    [middle, middle],
    // 4: center
    [corner, middle],
    // 5: middle-left (west)
    [boardSize - 1 - corner, middle],
    // 6: middle-right (east)
    [middle, corner],
    // 7: middle-top (north)
    [middle, boardSize - 1 - corner]
    // 8: middle-bottom (south)
  ];
  const handicapPatterns = {
    2: [0, 1],
    3: [0, 1, 2],
    4: [0, 1, 2, 3],
    5: [0, 1, 2, 3, 4],
    6: [0, 1, 2, 3, 5, 6],
    7: [0, 1, 2, 3, 5, 6, 4],
    8: [0, 1, 2, 3, 5, 6, 7, 8],
    9: [0, 1, 2, 3, 5, 6, 7, 8, 4]
  };
  const seen = /* @__PURE__ */ new Set();
  return handicapPatterns[handicap].map((idx) => positions[idx]).filter(([x, y]) => {
    const key = `${x},${y}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// kaya-main/packages/goboard/src/index.ts
var GoBoard = class _GoBoard {
  signMap;
  width;
  height;
  _captures;
  _koInfo;
  constructor(signMap = []) {
    this.signMap = signMap;
    this.height = signMap.length;
    this.width = this.height === 0 ? 0 : signMap[0].length;
    if (signMap.some((row) => row.length !== this.width)) {
      throw new Error("signMap is not well-formed");
    }
    this._captures = [0, 0];
    this._koInfo = { sign: 0, vertex: [-1, -1] };
  }
  static fromDimensions(width, height = width) {
    const signMap = Array.from({ length: height }, () => Array(width).fill(0));
    return new _GoBoard(signMap);
  }
  get(vertex) {
    const [x, y] = vertex;
    return this.signMap[y]?.[x] ?? null;
  }
  set(vertex, sign) {
    const [x, y] = vertex;
    if (this.has(vertex)) {
      this.signMap[y] = this.signMap[y].slice();
      this.signMap[y][x] = sign;
    }
    return this;
  }
  has(vertex) {
    const [x, y] = vertex;
    return x >= 0 && x < this.width && y >= 0 && y < this.height;
  }
  clear() {
    this.signMap = this.signMap.map((row) => row.map(() => 0));
    return this;
  }
  makeMove(sign, vertex, options = {}) {
    const {
      preventSuicide = false,
      preventOverwrite = false,
      preventKo = false,
      disableKoCheck = false,
      mutate = false
    } = options;
    const move = mutate ? this : this.clone();
    if (sign === 0 || !this.has(vertex)) return move;
    if (preventOverwrite && !!this.get(vertex)) {
      throw new Error("Overwrite prevented");
    }
    const normalizedSign = sign > 0 ? 1 : -1;
    if (preventKo && this._koInfo.sign === normalizedSign && this.vertexEquals(this._koInfo.vertex, vertex)) {
      throw new Error("Ko prevented");
    }
    move.set(vertex, normalizedSign);
    const neighbors = move.getNeighbors(vertex);
    const deadStones = [];
    const deadNeighbors = neighbors.filter(
      (n) => move.get(n) === -normalizedSign && !move.hasLiberties(n)
    );
    for (const n of deadNeighbors) {
      if (move.get(n) === 0) continue;
      for (const c of move.getChain(n)) {
        move.set(c, 0).setCaptures(normalizedSign, (x) => x + 1);
        deadStones.push(c);
      }
    }
    if (!disableKoCheck) {
      const liberties = move.getLiberties(vertex);
      const hasKo = deadStones.length === 1 && liberties.length === 1 && this.vertexEquals(liberties[0], deadStones[0]) && neighbors.every((n) => move.get(n) !== normalizedSign);
      move._koInfo = {
        sign: hasKo ? -normalizedSign : 0,
        vertex: hasKo ? deadStones[0] : [-1, -1]
      };
      if (deadStones.length === 0 && liberties.length === 0) {
        if (preventSuicide) {
          throw new Error("Suicide prevented");
        }
        for (const c of move.getChain(vertex)) {
          move.set(c, 0).setCaptures(-normalizedSign, (x) => x + 1);
        }
      }
    } else {
      move._koInfo = { sign: 0, vertex: [-1, -1] };
    }
    return move;
  }
  analyzeMove(sign, vertex) {
    const pass = sign === 0 || !this.has(vertex);
    const overwrite = !pass && !!this.get(vertex);
    const ko = this._koInfo.sign === sign && this.vertexEquals(this._koInfo.vertex, vertex);
    if (pass || overwrite) {
      return { pass, overwrite, capturing: false, suicide: false, ko, valid: false };
    }
    const tempBoard = this.clone();
    const normalizedSign = sign > 0 ? 1 : -1;
    tempBoard.set(vertex, normalizedSign);
    const neighbors = tempBoard.getNeighbors(vertex);
    const capturingChains = [];
    for (const n of neighbors) {
      if (tempBoard.get(n) === -normalizedSign && !tempBoard.hasLiberties(n)) {
        const chain = tempBoard.getChain(n);
        const alreadyCounted = capturingChains.some(
          (existingChain) => existingChain.some((v) => chain.some((cv) => tempBoard.vertexEquals(v, cv)))
        );
        if (!alreadyCounted) {
          capturingChains.push(chain);
        }
      }
    }
    const capturing = capturingChains.length > 0;
    for (const chain of capturingChains) {
      for (const capturedVertex of chain) {
        tempBoard.set(capturedVertex, 0);
      }
    }
    const suicide = !tempBoard.hasLiberties(vertex);
    const valid = !suicide && !ko;
    return { pass, overwrite, capturing, suicide, ko, valid };
  }
  getCaptures(sign) {
    return sign === 1 ? this._captures[0] : this._captures[1];
  }
  setCaptures(sign, mutator) {
    const index = sign === 1 ? 0 : 1;
    this._captures[index] = typeof mutator === "function" ? mutator(this._captures[index]) : mutator;
    return this;
  }
  isSquare() {
    return this.width === this.height;
  }
  isEmpty() {
    return this.signMap.every((row) => row.every((x) => !x));
  }
  isValid() {
    const liberties = {};
    for (let x = 0; x < this.width; x++) {
      for (let y = 0; y < this.height; y++) {
        const vertex = [x, y];
        const key = vertex.toString();
        if (this.get(vertex) === 0 || liberties[key]) continue;
        if (!this.hasLiberties(vertex)) return false;
        this.getChain(vertex).forEach((v) => {
          liberties[v.toString()] = true;
        });
      }
    }
    return true;
  }
  getDistance(vertex1, vertex2) {
    return Math.abs(vertex1[0] - vertex2[0]) + Math.abs(vertex1[1] - vertex2[1]);
  }
  getNeighbors(vertex) {
    const [x, y] = vertex;
    return [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1]
    ].filter((v) => this.has(v));
  }
  getConnectedComponent(vertex, predicate, result = []) {
    if (!this.has(vertex) || !predicate(vertex)) return result;
    const stringified = vertex.toString();
    if (result.some((v) => v.toString() === stringified)) return result;
    result.push(vertex);
    for (const neighbor of this.getNeighbors(vertex)) {
      this.getConnectedComponent(neighbor, predicate, result);
    }
    return result;
  }
  getChain(vertex) {
    const sign = this.get(vertex);
    if (sign === null || sign === 0) return [];
    return this.getConnectedComponent(vertex, (v) => this.get(v) === sign);
  }
  getRelatedChains(vertex) {
    const sign = this.get(vertex);
    if (sign === null || sign === 0) return [];
    const chains = [];
    for (const neighbor of this.getNeighbors(vertex)) {
      if (this.get(neighbor) === sign) {
        const chain = this.getChain(neighbor);
        if (!chains.some((c) => c.some((v) => chain.some((cv) => this.vertexEquals(v, cv))))) {
          chains.push(chain);
        }
      }
    }
    return chains.flat();
  }
  getLiberties(vertex) {
    const sign = this.get(vertex);
    if (!this.has(vertex) || sign === 0) return [];
    const chain = this.getChain(vertex);
    const liberties = [];
    const seen = {};
    for (const c of chain) {
      for (const neighbor of this.getNeighbors(c)) {
        const key = neighbor.toString();
        if (this.get(neighbor) === 0 && !seen[key]) {
          liberties.push(neighbor);
          seen[key] = true;
        }
      }
    }
    return liberties;
  }
  hasLiberties(vertex, visited = {}) {
    const sign = this.get(vertex);
    if (!this.has(vertex) || sign === 0) return false;
    const key = vertex.toString();
    if (visited[key]) return false;
    const neighbors = this.getNeighbors(vertex);
    if (neighbors.some((n) => this.get(n) === 0)) return true;
    visited[key] = true;
    return neighbors.filter((n) => this.get(n) === sign).some((n) => this.hasLiberties(n, visited));
  }
  clone() {
    const newSignMap = this.signMap.slice();
    const result = new _GoBoard(newSignMap);
    result._captures = [this._captures[0], this._captures[1]];
    result._koInfo = {
      sign: this._koInfo.sign,
      vertex: [this._koInfo.vertex[0], this._koInfo.vertex[1]]
    };
    return result;
  }
  /**
   * Check if two boards have identical content.
   * Compares signMap, captures, and ko state.
   * Used for reference stability optimization in caching.
   */
  equals(board) {
    if (board.width !== this.width || board.height !== this.height) {
      return false;
    }
    if (this._captures[0] !== board._captures[0] || this._captures[1] !== board._captures[1]) {
      return false;
    }
    if (this._koInfo.sign !== board._koInfo.sign || this._koInfo.vertex[0] !== board._koInfo.vertex[0] || this._koInfo.vertex[1] !== board._koInfo.vertex[1]) {
      return false;
    }
    for (let y = 0; y < this.height; y++) {
      const row1 = this.signMap[y];
      const row2 = board.signMap[y];
      if (row1 === row2) continue;
      for (let x = 0; x < this.width; x++) {
        if (row1[x] !== row2[x]) return false;
      }
    }
    return true;
  }
  diff(board) {
    if (board.width !== this.width || board.height !== this.height) {
      return null;
    }
    const result = [];
    for (let x = 0; x < this.width; x++) {
      for (let y = 0; y < this.height; y++) {
        const sign = board.get([x, y]);
        if (this.get([x, y]) !== sign) {
          result.push([x, y]);
        }
      }
    }
    return result;
  }
  stringifyVertex(vertex) {
    const alpha = "ABCDEFGHJKLMNOPQRSTUVWXYZ";
    if (!this.has(vertex)) return "";
    return alpha[vertex[0]] + (this.height - vertex[1]);
  }
  parseVertex(coord) {
    const alpha = "ABCDEFGHJKLMNOPQRSTUVWXYZ";
    if (coord.length < 2) return [-1, -1];
    const x = alpha.indexOf(coord[0].toUpperCase());
    const y = this.height - parseInt(coord.slice(1), 10);
    const v = [x, y];
    return this.has(v) ? v : [-1, -1];
  }
  getHandicapPlacement(count, options = {}) {
    const { tygem = false } = options;
    if (Math.min(this.width, this.height) <= 6 || count < 2) return [];
    const nearX = this.width >= 13 ? 3 : 2;
    const nearY = this.height >= 13 ? 3 : 2;
    const farX = this.width - nearX - 1;
    const farY = this.height - nearY - 1;
    const middleX = (this.width - 1) / 2;
    const middleY = (this.height - 1) / 2;
    const result = !tygem ? [
      [nearX, farY],
      [farX, nearY],
      [farX, farY],
      [nearX, nearY]
    ] : [
      [nearX, farY],
      [farX, nearY],
      [nearX, nearY],
      [farX, farY]
    ];
    if (this.width % 2 !== 0 && this.height % 2 !== 0 && this.width !== 7 && this.height !== 7) {
      if (count === 5) result.push([middleX, middleY]);
      result.push([nearX, middleY], [farX, middleY]);
      if (count === 7) result.push([middleX, middleY]);
      result.push([middleX, nearY], [middleX, farY], [middleX, middleY]);
    } else if (this.width % 2 !== 0 && this.width !== 7) {
      result.push([middleX, nearY], [middleX, farY]);
    } else if (this.height % 2 !== 0 && this.height !== 7) {
      result.push([nearX, middleY], [farX, middleY]);
    }
    return result.slice(0, count);
  }
  vertexEquals(v1, v2) {
    return v1[0] === v2[0] && v1[1] === v2[1];
  }
};
var index_default = GoBoard;
export {
  GoBoard,
  index_default as default,
  getHandicapStones
};
