import { TestBed } from "@angular/core/testing";
import { ConnectErrorDetailCodes as Codes } from "@openclaw/gateway-protocol/connect-error-details";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { setupRoot } from "../root/testing/root-fixture";
import { LoginView } from "./login-view";
import { prepareLoginDom } from "./testing/login-dom";

function mount(hasStoredDeviceToken = false) {
  prepareLoginDom();
  const root = setupRoot({
    snapshot: { lastError: "unauthorized", lastErrorCode: Codes.AUTH_TOKEN_MISMATCH },
  });
  root.hasStoredDeviceToken.mockReturnValue(hasStoredDeviceToken);
  Object.assign(TestBed.inject(APPLICATION_CONTEXT), { resourceBasePath: "/ui" });
  const fixture = TestBed.createComponent(LoginView);
  document.body.append(fixture.nativeElement);
  TestBed.tick();
  const element = fixture.nativeElement as HTMLElement;
  const find = <T extends HTMLElement>(selector: string) => element.querySelector<T>(selector)!;
  return { ...root, element, find };
}

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
});

describe("LoginView", () => {
  it("draws the failure of the gateway and connects with what is typed", () => {
    const { find, connect } = mount();
    expect(find(".login-gate__failure").dataset["kind"]).toBe("auth-failed");
    expect(find("img.login-gate__logo").getAttribute("src")).toMatch(/^\/ui\/favicon\.svg/u);
    const secret = find<HTMLInputElement>("#login-gate-credential");
    expect(secret.value).toBe("saved-token");
    secret.value = "typed-secret";
    secret.dispatchEvent(new Event("input", { bubbles: true }));
    find(".login-gate__connect").click();
    expect(connect).toHaveBeenCalledExactlyOnceWith({
      gatewayUrl: "wss://saved.example",
      token: "typed-secret",
      password: "",
    });
  });

  it("removes the picture that a warm start left on the page", () => {
    document.documentElement.setAttribute("data-openclaw-warm-frame", "");
    mount();
    expect(document.documentElement.hasAttribute("data-openclaw-warm-frame")).toBe(false);
  });

  it("opens the connection settings for a saved sign-in", () => {
    expect(mount().element.querySelector(".login-gate__recovery")).toBeNull();
    TestBed.resetTestingModule();
    const { find, navigate } = mount(true);
    find(".login-gate__recovery cds-button").click();
    expect(navigate).toHaveBeenCalledExactlyOnceWith("connection");
  });
});
