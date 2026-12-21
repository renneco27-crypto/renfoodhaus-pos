# Graph Report - ramenhaus  (2026-12-19)

## Corpus Check
- 8 files · ~1,485,474 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: .glb 6, .exr 2, (none) 1)

## Summary
- 1492 nodes · 3566 edges · 67 communities (34 shown, 28 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 43 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `8ada5386`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- cannon-es.js
- assets/motion.js
- server.py
- app-state.js
- .start
- o
- Vec3
- $d
- Narrowphase
- .get
- Ve
- .vsub
- Ray
- n
- .add
- AABB
- .constructor
- .dot
- .vadd
- .cross
- od
- Mat3
- zh
- Trimesh
- no
- Heightfield
- .applyForce
- Shape
- Broadphase
- World
- e
- Pr
- Quaternion
- Xs
- SAPBroadphase
- .solve
- RigidVehicle
- An
- zn
- .bindValue
- Hh
- m
- Body
- al
- Bs
- .constructor
- .vectorToWorldFrame
- Pool
- OctreeNode
- Constraint
- EventTarget
- Box
- fd
- .getValue
- ObjectCollisionMatrix
- ei
- oe
- Vn
- Sphere
- package.json
- .finish
- RenFOODHaus_Mock_Orders_Template_1cf20bdc.md

## God Nodes (most connected - your core abstractions)
1. `Vec3` - 103 edges
2. `Narrowphase` - 52 edges
3. `e` - 45 edges
4. `$d` - 40 edges
5. `o()` - 39 edges
6. `n()` - 33 edges
7. `get_conn()` - 30 edges
8. `od` - 29 edges
9. `ConvexPolyhedron` - 28 edges
10. `no` - 28 edges

## Surprising Connections (you probably didn't know these)
- `frame()` --indirect_call--> `h()`  [INFERRED]
  app-state.js → assets/motion.js

## Import Cycles
- None detected.

## Communities (67 total, 28 thin omitted)

### Community 0 - "cannon-es.js"
Cohesion: 0.01
Nodes (251): a, ab, additions, addToWlambda_temp, antip_neg, applyForce_f, applyForce_r, applyForce_r_unit (+243 more)

### Community 1 - "assets/motion.js"
Cohesion: 0.03
Nodes (59): $a(), aa(), ac(), Ae(), ba(), bl(), Da(), dr() (+51 more)

### Community 2 - "server.py"
Cohesion: 0.07
Nodes (82): Any, BaseModel, Connection, datetime, delete, get, middleware, on_event (+74 more)

### Community 3 - "app-state.js"
Cohesion: 0.10
Nodes (38): animateElements(), apiPatch(), apiPost(), apiPostFull(), enhanceSidebarAndMobile(), ensureBellPopover(), ensureCommsDrawer(), escapeHtml() (+30 more)

### Community 4 - ".start"
Cohesion: 0.13
Nodes (15): bh(), bu(), eu, gu(), ia(), ku(), qn(), Sh() (+7 more)

### Community 5 - "o"
Cohesion: 0.09
Nodes (19): cp(), duration(), fi(), getBaseTargetFromProps(), getDefaultValue(), Ho(), iterationDuration(), Ki() (+11 more)

### Community 6 - "Vec3"
Cohesion: 0.08
Nodes (6): ConeEquation, ContactEquation, RaycastResult, RotationalEquation, Vec3, WheelInfo

### Community 7 - "$d"
Cohesion: 0.13
Nodes (4): $d, i, Wd(), zd()

### Community 9 - ".get"
Cohesion: 0.11
Nodes (27): ah(), ch(), Dd(), dh(), ee(), eh(), F(), Gh() (+19 more)

### Community 10 - "Ve"
Cohesion: 0.08
Nodes (23): Ce(), De(), ds(), Fn(), follow(), Gi(), Gs, hs() (+15 more)

### Community 12 - "Ray"
Cohesion: 0.11
Nodes (3): DistanceConstraint, distanceFromIntersection(), Ray

### Community 13 - "n"
Cohesion: 0.10
Nodes (20): au, be(), ct(), cu(), et(), Fa(), ht(), iu() (+12 more)

### Community 14 - ".add"
Cohesion: 0.11
Nodes (13): bc(), _c, ga(), Gc(), hc(), Kc(), pt(), Qa() (+5 more)

### Community 16 - ".constructor"
Cohesion: 0.09
Nodes (8): ArrayCollisionMatrix, ContactMaterial, getKey(), GSSolver, Material, OverlapKeeper, TupleDictionary, unpackAndPush()

### Community 17 - ".dot"
Cohesion: 0.13
Nodes (3): ConvexPolyhedron, Cylinder, JacobianElement

### Community 18 - ".vadd"
Cohesion: 0.14
Nodes (4): calcRollingFriction(), computeImpulseDenominator(), RaycastVehicle, resolveSingleBilateral()

### Community 19 - ".cross"
Cohesion: 0.17
Nodes (3): Equation, FrictionEquation, RotationalMotorEquation

### Community 20 - "od"
Cohesion: 0.11
Nodes (4): od, rd, sortInstanceNodePosition(), Th()

### Community 22 - "zh"
Cohesion: 0.17
Nodes (17): animateValues(), ar(), co(), Do(), Fh(), Ih(), jo(), Kh() (+9 more)

### Community 27 - "Shape"
Cohesion: 0.11
Nodes (3): Particle, Plane, Shape

### Community 28 - "Broadphase"
Cohesion: 0.16
Nodes (3): Broadphase, GridBroadphase, NaiveBroadphase

### Community 30 - "e"
Cohesion: 0.16
Nodes (6): bi(), e, fl(), interpolateProjection(), ml(), rc()

### Community 36 - ".solve"
Cohesion: 0.22
Nodes (6): bfs(), getUnvisitedNode(), Solver, sortById(), SplitSolver, visitFunc()

### Community 38 - "An"
Cohesion: 0.21
Nodes (3): An, Es(), Un()

### Community 39 - "zn"
Cohesion: 0.22
Nodes (9): cancel(), Dn(), Gn(), Hn(), Jn(), onStop(), release(), Wn() (+1 more)

### Community 44 - "al"
Cohesion: 0.27
Nodes (3): al(), hl(), ll()

### Community 45 - "Bs"
Cohesion: 0.35
Nodes (9): Bs(), In(), Os(), pause(), play(), speed(), time(), Xn() (+1 more)

### Community 46 - ".constructor"
Cohesion: 0.24
Nodes (7): ad(), cd(), ed(), Jh(), ld(), nd(), scrapeMotionValuesFromProps()

### Community 47 - ".vectorToWorldFrame"
Cohesion: 0.28
Nodes (3): ConeTwistConstraint, LockConstraint, PointToPointConstraint

### Community 53 - "fd"
Cohesion: 0.33
Nodes (7): ca(), fd(), or(), Sd(), Td(), track(), ud()

### Community 54 - ".getValue"
Cohesion: 0.62
Nodes (3): id(), io(), Lo()

### Community 56 - "ei"
Cohesion: 0.53
Nodes (3): Bn(), ei(), On()

### Community 57 - "oe"
Cohesion: 0.33
Nodes (3): he(), oe(), se()

### Community 61 - "package.json"
Cohesion: 0.50
Nodes (3): dependencies, motion, motion

## Knowledge Gaps
- **254 isolated node(s):** `reverse_eqns`, `Vec3_tangents_n`, `Vec3_tangents_randVec`, `antip_neg`, `tmp$1` (+249 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 492 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **28 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Vec3` connect `Vec3` to `cannon-es.js`, `.vsub`, `Ray`, `AABB`, `.constructor`, `.dot`, `.vadd`, `.cross`, `Mat3`, `Trimesh`, `Heightfield`, `.applyForce`, `Shape`, `Broadphase`, `.vmult`, `Quaternion`, `RigidVehicle`, `Body`, `.vectorToWorldFrame`, `Pool`, `Box`, `Sphere`?**
  _High betweenness centrality (0.054) - this node is a cross-community bridge._
- **Why does `Narrowphase` connect `Narrowphase` to `cannon-es.js`, `.vmult`, `.vsub`, `Ray`, `AABB`, `Pool`, `.constructor`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Why does `Heightfield` connect `Heightfield` to `cannon-es.js`, `.vmult`, `Narrowphase`, `.vsub`, `.vectorToWorldFrame`, `.dot`, `.applyForce`, `Shape`?**
  _High betweenness centrality (0.023) - this node is a cross-community bridge._
- **What connects `reverse_eqns`, `Vec3_tangents_n`, `Vec3_tangents_randVec` to the rest of the system?**
  _254 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `cannon-es.js` be split into smaller, more focused modules?**
  _Cohesion score 0.007936507936507936 - nodes in this community are weakly interconnected._
- **Should `assets/motion.js` be split into smaller, more focused modules?**
  _Cohesion score 0.031140350877192982 - nodes in this community are weakly interconnected._
- **Should `server.py` be split into smaller, more focused modules?**
  _Cohesion score 0.06597819850831899 - nodes in this community are weakly interconnected._