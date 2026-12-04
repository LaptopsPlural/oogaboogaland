(() => {
  "use strict";
  const BL = window.BL;
  BL.characters.add({
    handle: "hodldee", display: "HodlDee",
    joined: 1788296241, lastCommit: 1788362350,
    look: { skin: "#a3ced7", hair: "#b58b66", bald: true, fur: "#243b50", eyeColor: "#76dbff", face: "beard", build: "normal" },
    voice: { poke: "Cold storage.", idle: ["My keys stay with me.", "Stack sats."] },
    dress: {
      torso(k, v) {
        const coat = k.color("#28495e"), trim = k.color("#c4e2ed"), belt = k.color("#192b38");
        v.fill(0, 8, 4, 9, 0, 5, coat);
        v.fill(0, 8, 4, 4, 0, 5, belt);
        v.fill(0, 8, 9, 9, 0, 5, trim);
        v.fill(4, 4, 5, 8, 5, 5, trim);
        v.set(4, 4, 5, k.color("#d3aa5a"));
      },
      hatNodes(k) {
        const mesh = BL.models.geometry(), u = k.u;
        const section = (w, low, high, z, lip) => [
          [-w * 0.68, low], [w * 0.68, low], [w, low + 1.5],
          [w, high - 2.2], [w * 0.67, high - 0.45], [0, high],
          [-w * 0.67, high - 0.45], [-w, high - 2.2], [-w, low + 1.5]
        ].map(([x, y]) => BL.models.pushVert(mesh, x * u, y * u, (z + (lip ? Math.max(0, y - 5) * 0.18 : 0)) * u));
        const rings = [
          section(3.6, -1.8, 8.7, -5.3), section(4.95, -2.3, 10, -3.9),
          section(4.9, -2.35, 9.8, 2.8), section(4.65, -2.1, 9.35, 5.3, true),
          section(3.6, -1.65, 7.65, 5.55, true)
        ];
        const inside = [
          section(3.4, -1.5, 8.4, -5), section(4.65, -2, 9.7, -3.7),
          section(4.6, -2.05, 9.5, 2.7), section(4.35, -1.8, 9.05, 5.1, true), rings[4]
        ];
        const cloth = ["#213749", "#294356", "#335368", "#6c91a1"];
        const lining = BL.math.hexToRgb("#16242f");
        BL.models.face(mesh, rings[0].slice().reverse(), BL.math.hexToRgb(cloth[0]));
        BL.models.face(mesh, inside[0], lining);
        for (let r = 0; r < rings.length - 1; r++) {
          for (let i = 0; i < rings[r].length; i++) {
            const j = (i + 1) % rings[r].length;
            BL.models.face(mesh, [rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i]], BL.math.hexToRgb(cloth[r]));
            BL.models.face(mesh, [inside[r + 1][i], inside[r + 1][j], inside[r][j], inside[r][i]], lining);
          }
        }
        BL.scene.addChild(k.parts.head, BL.scene.createNode({ geometry: mesh }));
      },
      model(k, wear) {
        const P = k.P, palette = [];
        const skin = BL.math.hexToRgb(k.traits.skin), hair = BL.math.hexToRgb(k.traits.hair);
        palette[P.skin] = skin;
        palette[P.hair] = hair;
        palette[P.hairDk] = hair.map(c => Math.round(c * 0.85));
        palette[P.nose] = skin.map(c => Math.min(255, Math.round(c * 1.18)));
        const heads = BL.heroBody.head(k, { palette, P });
        for (const mesh of [heads.headOpen, heads.headClosed]) {
          const vertices = mesh.verts;
          for (let i = 0; i < vertices.length; i += 3) {
            const y = vertices[i + 1] / k.u;
            if (y < 1.5 && vertices[i + 2] > k.u) {
              const taper = Math.min(1, (1.5 - y) / 3.5);
              vertices[i] *= 1 - 0.43 * taper;
            }
          }
          for (const face of mesh.faces) {
            const y = face.i.reduce((sum, i) => sum + vertices[3 * i + 1], 0) / (face.i.length * k.u);
            if (y < 0 && face.color[0] > face.color[1] && face.color[1] > face.color[2]) {
              face.color = face.color.map(c => Math.round(c * (y < -1 ? 0.78 : 0.9)));
            }
          }
        }
        return { ...wear(), ...heads };
      },
      extras(k) {
        const head = k.parts.head;
        head.scale.x *= 0.89;
        head.scale.y *= 0.89;
        head.scale.z *= 0.89;
      },
      club(k) {
        const u = k.u, gold = "#d0a047", light = "#f2d48c";
        const block = (x, y, w, h, color) => BL.models.box({
          w: w * u, h: h * u, d: 1.4 * u, offset: { x: -x * u, y: (7.6 - y) * u }, color
        });
        const loop = BL.models.geometry();
        const rim = (w, h, clip, z) => [
          [-w + clip, -h], [w - clip, -h], [w, -h + clip], [w, h - clip],
          [w - clip, h], [-w + clip, h], [-w, h - clip], [-w, -h + clip]
        ].map(([x, y]) => BL.models.pushVert(loop, x * u, (y - 4.4) * u, z * u));
        const outer = rim(2.85, 3.05, 1.02, 0.7), inner = rim(1.65, 1.75, 0.55, 0.7);
        const back = rim(2.85, 3.05, 1.02, -0.7), hole = rim(1.65, 1.75, 0.55, -0.7);
        const quad = (indices, tint) => BL.models.face(loop, indices, BL.math.hexToRgb(tint));
        for (let i = 0; i < 8; i++) {
          const j = (i + 1) % 8;
          quad([outer[i], outer[j], inner[j], inner[i]], gold);
          quad([back[j], back[i], hole[i], hole[j]], gold);
          quad([back[i], back[j], outer[j], outer[i]], i === 4 ? light : gold);
          quad([inner[i], inner[j], hole[j], hole[i]], "#b88638");
        }
        const key = BL.models.merge(
          block(0, 3.6, 1.45, 12, gold), block(1.8125, -1.8, 2.175, 1.3, light),
          block(1.1, 0.5, 2.2, 1.15, gold), loop
        );
        return { default: key, rest: { x: 0, z: 0.12 }, carry: { x: 0, z: 0.8 } };
      }
    }
  });
})();
