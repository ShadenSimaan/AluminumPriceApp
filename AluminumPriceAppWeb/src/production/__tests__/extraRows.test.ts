// Pieces added by hand with the + of a job section: kept when the data is saved and loaded, ordered, and costed.
import { describe, expect, it } from "vitest";
import { DEFAULT_SHUTTER_MOTORS } from "../../quote/shutterMotors";
import { jobBoxRows, jobShutterRows } from "../boxShutterOrder";
import { effectiveCatalog, newProject, normalizeProductionState } from "../catalog";
import { computeProject } from "../compute";
import { jobMotorRows } from "../motorOrder";
import type { ProjectRecord } from "../types";

const size = { reference: "A", location: "", widthCm: 200, heightCm: 180, qty: 2 };
const settings = normalizeProductionState(undefined).settings;
const project: ProjectRecord = {
  ...newProject("q", settings),
  extraCosts: [],
  extraHardware: [{ id: "h", makat: "H1", name: "ידית", series: "", supplier: "", qty: 3, unitPrice: 40 }],
  extraMotors: [{ id: "m", ...size }],
  extraBoxes: [{ id: "b", ...size }],
  extraShutters: [{ id: "s", ...size }],
  extraCuts: [{ id: "c", makat: "X1", name: "פרופיל", series: "", weightGm: 1000, lengthMm: 1500, count: 3, note: "" }],
};
const cost = (p: ProjectRecord) =>
  computeProject({ items: [], freeFormAdditions: [], taxPercentText: "18", discountPercentText: "", discountFinalText: "" } as unknown as Parameters<typeof computeProject>[0], p, settings, effectiveCatalog(settings), [], DEFAULT_SHUTTER_MOTORS);

describe("rows added by hand", () => {
  it("survive saving and loading", () => {
    const loaded = normalizeProductionState(JSON.parse(JSON.stringify({ projects: { q: project } }))).projects.q;
    for (const k of ["extraHardware", "extraMotors", "extraBoxes", "extraShutters", "extraCuts"] as const) expect(loaded[k]).toEqual(project[k]);
  });

  it("are on the orders", () => {
    const motor = jobMotorRows([], DEFAULT_SHUTTER_MOTORS, project)[0];
    expect(motor).toMatchObject({ qty: 2, extraId: "m", no: 1 });
    expect(jobBoxRows(project, DEFAULT_SHUTTER_MOTORS.boxes)[0]).toMatchObject({ widthCm: 200, heightCm: 180, qty: 2, extra: true });
    expect(jobShutterRows(project, DEFAULT_SHUTTER_MOTORS.rollerShutters)[0]).toMatchObject({ areaM2: 3.6, qty: 2, extra: true });
  });

  it("hardware, motors and cut pieces are in the job's cost", () => {
    const c = cost(project);
    const motor = jobMotorRows([], DEFAULT_SHUTTER_MOTORS, project)[0];
    expect(c.costs.hardware).toBeCloseTo(3 * 40);
    expect(c.costs.motors).toBeCloseTo(2 * motor.price!);
    expect(c.groups).toHaveLength(1);
    expect(c.groups[0].plan.bars).toHaveLength(1);
    expect(c.costs.aluminum).toBeGreaterThan(0);
    expect(cost({ ...project, extraHardware: [], extraMotors: [], extraBoxes: [], extraShutters: [], extraCuts: [] }).costs.total).toBe(0);
  });
});
