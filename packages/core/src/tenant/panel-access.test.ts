import { describe, expect, it } from "vitest";

import { evaluatePanelAccess } from "./panel-access";

describe("evaluatePanelAccess (MT-4)", () => {
  it("SUPERADMIN solo en host de plataforma", () => {
    expect(
      evaluatePanelAccess({
        role: "SUPERADMIN",
        sessionTenantId: null,
        onPlatformHost: true,
        hostTenantId: null,
      }),
    ).toBe("ok");
    expect(
      evaluatePanelAccess({
        role: "SUPERADMIN",
        sessionTenantId: null,
        onPlatformHost: false,
        hostTenantId: "t_a",
      }),
    ).toBe("wrong-host");
  });

  it("ADMIN solo en el host de SU barbería", () => {
    expect(
      evaluatePanelAccess({
        role: "ADMIN",
        sessionTenantId: "t_a",
        onPlatformHost: false,
        hostTenantId: "t_a",
      }),
    ).toBe("ok");
  });

  it("ADMIN de A en el host de B → wrong-host (aislamiento de marca)", () => {
    expect(
      evaluatePanelAccess({
        role: "ADMIN",
        sessionTenantId: "t_a",
        onPlatformHost: false,
        hostTenantId: "t_b",
      }),
    ).toBe("wrong-host");
  });

  it("personal de barbería en host de plataforma → wrong-host", () => {
    for (const role of ["ADMIN", "ASESOR", "BARBERO"] as const) {
      expect(
        evaluatePanelAccess({
          role,
          sessionTenantId: "t_a",
          onPlatformHost: true,
          hostTenantId: null,
        }),
      ).toBe("wrong-host");
    }
  });

  it("host que no resuelve a ningún tenant → wrong-host para personal", () => {
    expect(
      evaluatePanelAccess({
        role: "BARBERO",
        sessionTenantId: "t_a",
        onPlatformHost: false,
        hostTenantId: null,
      }),
    ).toBe("wrong-host");
  });
});
