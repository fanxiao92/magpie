// Extracted from makecindy/cindy @ e39f54d24165ad2e4d03988e66ed928efda883c2; Apache-2.0. See third-party/CINDY-NOTICE.md.

// ../cindy-source/packages/auth-client/src/client.ts
import { z as z2 } from "zod";

// ../cindy-source/packages/auth-client/src/types.ts
import { z } from "zod";
var authRegionSchema = z.enum(["cn", "global"]);
var socialProviderSchema = z.enum(["apple", "google", "wechat"]);
var membershipSchema = z.object({
  tapdbChargeAlias: z.string().optional(),
  tapdbUsageAlias: z.string().optional(),
  id: z.string().min(1),
  passportId: z.string().min(1).optional(),
  kind: z.enum(["personal", "org"]),
  role: z.enum(["owner", "admin", "member"]),
  displayName: z.string(),
  // 用户自助设置的头像(auth-server PATCH /api/me/profile);null = 未设置。
  // optional 兼容尚未升级的旧 auth-server 响应(缺字段不整份拒绝)。
  avatarUrl: z.string().nullable().optional(),
  email: z.string().nullable(),
  orgId: z.string().nullable(),
  orgName: z.string().nullable(),
  // 企业实名与部门(auth-server GET /api/me 组织身份新增);personal 或未升级服务端省略。
  enterpriseName: z.string().nullable().optional(),
  department: z.string().nullable().optional(),
  departmentPath: z.array(z.string()).nullable().optional(),
  // 企业 logo(auth console 组织设置上传);personal 或未设置 = null。
  // optional 兼容尚未升级的旧 auth-server 响应(缺字段不整份拒绝)。
  orgLogoUrl: z.string().nullable().optional()
});
var captchaRequiredActionSchema = z.enum([
  "email_request_code",
  "phone_request_code"
]);
var captchaConfigSchema = z.object({
  provider: z.literal("turnstile"),
  siteKey: z.string().min(1),
  // 服务端可 append-only 扩展动作；当前客户端预认邮箱与短信发码，其他未知
  // 动作忽略，避免一个未来动作让整份 providers 响应解析失败。
  requiredFor: z.array(z.string()).transform(
    (actions) => actions.filter(
      (action) => captchaRequiredActionSchema.safeParse(action).success
    )
  )
});
var providerConfigSchema = z.object({
  region: authRegionSchema,
  attribution: z.enum(["phone", "email"]),
  email: z.boolean(),
  phone: z.boolean(),
  social: z.array(socialProviderSchema),
  // optional 兼容尚未升级的旧 auth-server 响应(缺字段不整份拒绝)。
  captcha: captchaConfigSchema.optional()
});
var ssoOrgConnectionSchema = z.object({
  connectionId: z.string().min(1),
  protocol: z.enum(["oidc", "saml", "cas"]),
  connectionName: z.string()
});
var ssoOrgDiscoverySchema = z.object({
  region: authRegionSchema,
  orgName: z.string(),
  // 不设 min(1)：服务端对「企业存在但未启用 SSO」可能返回 200 + connections:[]。
  // 让空数组通过 schema 校验，由 CindyAuthClient.discoverSsoOrg 显式映射成精确的
  // ORG_SSO_NOT_FOUND，而不是被当成 INVALID_RESPONSE 落到通用错误文案。
  connections: z.array(ssoOrgConnectionSchema)
});
var loginMethodSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("email_code") }),
  z.object({
    type: z.literal("sso"),
    connectionId: z.string().min(1),
    protocol: z.enum(["oidc", "saml", "cas"]),
    orgName: z.string(),
    connectionName: z.string(),
    ssoRequired: z.boolean()
  })
]);
var knownLoginMethodTypes = /* @__PURE__ */ new Set(["email_code", "sso"]);
function recognizeLoginMethods(items) {
  return items.flatMap((item) => {
    if (typeof item === "object" && item !== null && "type" in item && typeof item.type === "string" && item.type.length > 0 && !knownLoginMethodTypes.has(item.type)) {
      return [];
    }
    return [loginMethodSchema.parse(item)];
  });
}
var tokenPairSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  membership: membershipSchema
});
var accountTokenPairSchema = z.object({
  accountToken: z.string().min(1),
  accountRefreshToken: z.string().min(1)
});
var optionalAccountTokenFields = {
  accountToken: z.string().min(1).optional(),
  accountRefreshToken: z.string().min(1).optional(),
  accountDeletionRestored: z.literal(true).optional()
};
var okOutcomeSchema = tokenPairSchema.extend({
  status: z.literal("ok"),
  ...optionalAccountTokenFields
});
var selectAccountOutcomeSchema = z.object({
  status: z.literal("select_account"),
  loginTicket: z.string().min(1),
  accounts: z.array(membershipSchema).min(1),
  ...optionalAccountTokenFields
});
var bindingRequiredOutcomeSchema = z.object({
  status: z.literal("binding_required"),
  bindType: z.enum(["phone", "email"]),
  bindTicket: z.string().min(1)
});
var ssoVerificationRequiredOutcomeSchema = z.object({
  status: z.literal("sso_verification_required"),
  verificationTicket: z.string().min(1),
  channel: z.enum(["email", "sms"]),
  targetMasked: z.string().min(1)
});
var signupRequiredOutcomeSchema = z.object({
  status: z.literal("signup_required"),
  signupTicket: z.string().min(1),
  channel: z.string().min(1).max(32),
  targetMasked: z.string().min(1).optional()
});
var loginOutcomeSchema = z.discriminatedUnion("status", [
  okOutcomeSchema,
  selectAccountOutcomeSchema,
  bindingRequiredOutcomeSchema,
  ssoVerificationRequiredOutcomeSchema,
  signupRequiredOutcomeSchema
]).superRefine((outcome, ctx) => {
  if (outcome.status !== "ok" && outcome.status !== "select_account") return;
  if (Boolean(outcome.accountToken) !== Boolean(outcome.accountRefreshToken)) {
    ctx.addIssue({
      code: "custom",
      message: "accountToken and accountRefreshToken must be returned together"
    });
  }
});
var qrRegionSchema = authRegionSchema;
var qrExpiresAtSchema = z.string().min(1);
var qrLoginHandoffCreatedSchema = z.object({
  handoffId: z.string().min(1),
  scanToken: z.string().min(1),
  expiresAt: qrExpiresAtSchema,
  region: qrRegionSchema
});
var qrRequesterInfoSchema = z.object({
  clientType: z.enum(["desktop", "mobile", "web"]),
  deviceName: z.string().optional(),
  platform: z.string().optional()
});
var qrLoginPollSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("pending"), expiresAt: qrExpiresAtSchema }),
  z.object({ status: z.literal("denied") }),
  z.object({ status: z.literal("expired") }),
  z.object({ status: z.literal("approved"), outcome: loginOutcomeSchema })
]);
var qrHandoffStateSchema = z.union([
  z.object({
    status: z.enum(["pending", "claimed", "approved", "denied"]),
    expiresAt: qrExpiresAtSchema,
    requester: qrRequesterInfoSchema.optional()
  }),
  z.object({ status: z.literal("expired") })
]);
var accountMembershipSchema = membershipSchema.extend({
  orgSlug: z.string().nullable()
});
var meResponseSchema = z.object({
  membership: membershipSchema.extend({
    // Only a fresh response for the active organization can grant this capability.
    companyTokenReporting: z.object({ participating: z.boolean(), models: z.array(z.string()), orgRevision: z.number().int().nonnegative(), memberRevision: z.number().int().nonnegative() }).optional().catch(void 0)
  }),
  passportId: z.string().min(1),
  identities: z.array(membershipSchema)
});
var accountDeletionAvailabilitySchema = z.object({
  available: z.boolean(),
  verification: z.object({
    channel: z.enum(["email", "sms"]),
    maskedTarget: z.string().min(1)
  }).optional(),
  manualAppleRevocationRequired: z.boolean()
});
var accountDeletionChallengeSchema = z.object({
  challengeId: z.string().min(1),
  receiptToken: z.string().min(1),
  channel: z.enum(["email", "sms"]),
  maskedTarget: z.string().min(1),
  expiresAt: z.string().datetime()
});
var accountDeletionStatusSchema = z.object({
  status: z.enum(["pending", "processing", "completed", "cancelled"]),
  requestedAt: z.string().datetime(),
  deleteAfter: z.string().datetime(),
  processingAt: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
  cancelledAt: z.string().datetime().optional()
});
var accountContactSchema = z.object({
  id: z.string().min(1).optional(),
  type: z.enum(["email", "phone"]),
  value: z.string().min(1),
  verifiedAt: z.string(),
  changeable: z.boolean().optional()
});
var accountIdentitiesSchema = z.object({
  contacts: z.array(accountContactSchema)
});
var contactChangeCodeSentSchema = z.object({
  status: z.literal("sent"),
  channel: z.enum(["email", "sms"]),
  maskedTarget: z.string().min(1)
});
var contactChangeTicketSchema = z.object({
  changeTicket: z.string().min(1),
  type: z.enum(["email", "phone"]),
  expiresAt: z.string().datetime()
});
var contactChangeConfirmedSchema = z.object({
  status: z.literal("ok"),
  contact: accountContactSchema
});
var desktopAuthorizationPollSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("pending") }),
  z.object({ status: z.literal("ok"), code: z.string().min(1) }),
  z.object({ status: z.literal("error"), error: z.string().min(1) }),
  z.object({ status: z.literal("expired") })
]);

// ../cindy-source/packages/auth-client/src/client.ts
var AuthApiError = class extends Error {
  constructor(code, statusCode, message, retryAt, serverCode, requestId) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.retryAt = retryAt;
    this.serverCode = serverCode;
    this.requestId = requestId;
    this.name = "AuthApiError";
  }
  code;
  statusCode;
  retryAt;
  serverCode;
  requestId;
};
var REQUEST_ID_HEADERS = ["x-request-id", "x-litellm-call-id"];
var REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
var PHONE_SHAPED_REQUEST_ID = /^(?:\+\d{1,3}[\s.-]?)?(?:\d[\s.-]?){6,14}\d$/;
var SECRET_PREFIX = /^(?:sk-|pk-|rk-|ak-|gh[pousr]_|github_pat_|xox[baprs]-)/i;
var CREDENTIAL_WORD_PREFIX = /^(?:Bearer|Basic|Token)(?:\s|sk-|pk-|[A-Za-z0-9._:-]{8,})/i;
function logSafeRequestId(value) {
  if (!REQUEST_ID_PATTERN.test(value)) return void 0;
  if (PHONE_SHAPED_REQUEST_ID.test(value)) return void 0;
  if (SECRET_PREFIX.test(value) || CREDENTIAL_WORD_PREFIX.test(value)) {
    return void 0;
  }
  return value;
}
function logSafeServerErrorCode(value) {
  if (!REQUEST_ID_PATTERN.test(value)) return void 0;
  if (PHONE_SHAPED_REQUEST_ID.test(value)) return void 0;
  if (SECRET_PREFIX.test(value)) return void 0;
  return value;
}
function authRequestId(response) {
  for (const name of REQUEST_ID_HEADERS) {
    const value = response.headers?.get(name)?.trim();
    if (!value) continue;
    const safe = logSafeRequestId(value);
    if (safe) return safe;
  }
  return void 0;
}
function retryAfterDeadline(response) {
  const value = response.headers?.get("retry-after")?.trim();
  if (!value) return void 0;
  const now = Date.now();
  let deadline;
  if (/^\d+$/.test(value)) {
    deadline = now + Number(value) * 1e3;
  } else {
    if (!/[A-Za-z]{3}/.test(value)) return void 0;
    const date = Date.parse(value);
    const serverDate = Date.parse(response.headers?.get("date") ?? "");
    deadline = Number.isFinite(serverDate) ? now + Math.max(0, date - serverDate) : date;
  }
  return Number.isSafeInteger(deadline) && deadline >= 0 && deadline <= 864e13 ? Math.max(now, deadline) : void 0;
}
var DESKTOP_AUTHORIZATION_POLL_TIMEOUT_MS = 3e4;
var QR_LOGIN_POLL_TIMEOUT_MS = 15e3;
var errorResponseSchema = z2.object({
  error: z2.object({ code: z2.string().optional(), message: z2.string().optional() }).optional(),
  code: z2.string().optional(),
  message: z2.string().optional()
});
function serverErrorCode(data) {
  const parsed = errorResponseSchema.safeParse(data);
  const code = parsed.success ? parsed.data.error?.code ?? parsed.data.code : void 0;
  return code && logSafeServerErrorCode(code) ? code : void 0;
}
function contactChangeTargetBody(target) {
  return target.type === "phone" ? { phone: target.phone } : { email: target.email };
}
var CindyAuthClient = class {
  constructor(options) {
    this.options = options;
    let baseUrl = options.baseUrl;
    while (baseUrl.endsWith("/")) baseUrl = baseUrl.slice(0, -1);
    this.baseUrl = baseUrl;
    this.timeoutMs = options.timeoutMs ?? 15e3;
    authRegionSchema.parse(options.region);
  }
  options;
  baseUrl;
  timeoutMs;
  async getProviders() {
    const providers = await this.request(
      "/api/auth/providers",
      providerConfigSchema
    );
    if (providers.region !== this.options.region) {
      throw new AuthApiError(
        "REGION_MISMATCH",
        0,
        `Configured ${this.options.region} build received ${providers.region} auth deployment`
      );
    }
    return providers;
  }
  async discover(email) {
    const result = await this.request(
      "/api/auth/discovery",
      z2.object({ methods: z2.array(z2.unknown()) }),
      { email }
    );
    let methods;
    try {
      methods = recognizeLoginMethods(result.methods);
    } catch {
      throw new AuthApiError(
        "INVALID_RESPONSE",
        200,
        "Authentication server returned a malformed known login method"
      );
    }
    if (result.methods.length > 0 && methods.length === 0) {
      throw new AuthApiError(
        "INVALID_RESPONSE",
        200,
        "Authentication server returned no recognized login methods"
      );
    }
    return methods;
  }
  /** 企业 SSO 入口：组织 ID、slug 或已验证域名 → 已启用的 SSO 连接。 */
  async discoverSsoOrg(org) {
    const discovery = await this.request(
      "/api/auth/sso/discovery",
      ssoOrgDiscoverySchema,
      { org }
    );
    if (discovery.region !== this.options.region) {
      throw new AuthApiError(
        "REGION_MISMATCH",
        0,
        `Queried ${this.options.region} auth deployment returned ${discovery.region}`
      );
    }
    if (discovery.connections.length === 0) {
      throw new AuthApiError(
        "ORG_SSO_NOT_FOUND",
        200,
        "Enterprise exists but has no SSO connection enabled"
      );
    }
    return discovery;
  }
  async requestCode(kind, identifier, options = {}) {
    const body = {
      ...kind === "email" ? { email: identifier } : { phone: identifier },
      locale: this.options.locale,
      // 仅有值时携带：旧 auth-server 的 zod 会忽略未知字段，但保持最小请求面。
      ...options.captchaToken ? { captchaToken: options.captchaToken } : {}
    };
    await this.request(
      `/api/auth/${kind}/request-code`,
      z2.object({ status: z2.literal("sent") }),
      body
    );
  }
  verifyCode(kind, identifier, code) {
    const body = {
      ...kind === "email" ? { email: identifier } : { phone: identifier },
      code,
      deviceId: this.options.deviceId,
      clientType: this.options.clientType,
      locale: this.options.locale,
      ...this.capabilityField()
    };
    return this.request(
      `/api/auth/${kind}/verify-code`,
      loginOutcomeSchema,
      body
    );
  }
  exchangeAuthorizationCode(code, codeVerifier) {
    return this.request("/api/auth/token", loginOutcomeSchema, {
      grantType: "authorization_code",
      code,
      codeVerifier,
      deviceId: this.options.deviceId
    });
  }
  /**
   * 托管回调链路:取回 auth-server 暂存的一次性授权码(语义见
   * `desktopAuthorizationPollSchema`)。调用方在系统浏览器授权期间反复轮询,
   * 拿到 `ok` 后照常走 `exchangeAuthorizationCode` 完成 PKCE 兑换。
   *
   * **取回凭据是 `pollSecret`,不是 `client_state`。** 两者的关系是
   * `client_state = base64url(sha256(pollSecret))`(desktop 侧实现见
   * apps/desktop/src/main/authHostedCallback.ts 的 deriveClientStateFromPollSecret):
   * 经过系统浏览器的只有哈希值,原像只留在发起端进程内,不落盘、不进日志。
   *
   * 为什么必须分开:`client_state` 会作为 authorize 的 query 参数进入浏览器地址栏
   * 与导航历史。若直接拿它当取回凭据,任何能读到浏览历史的扩展或同机进程都可以抢先
   * 调用这个未鉴权接口把一次性结果消费掉——授权码本身受 PKCE 保护换不到 token,但
   * 真正的客户端会拿到 `expired`,登录被打断。
   */
  pollDesktopAuthorization(pollSecret, options = {}) {
    return this.request(
      "/api/auth/desktop/callback/poll",
      desktopAuthorizationPollSchema,
      { pollSecret, deviceId: this.options.deviceId },
      {
        timeoutMs: DESKTOP_AUTHORIZATION_POLL_TIMEOUT_MS,
        signal: options.signal
      }
    );
  }
  exchangeNativeSocial(provider, credential) {
    return this.request(`/api/auth/social/${provider}`, loginOutcomeSchema, {
      ...credential,
      deviceId: this.options.deviceId,
      clientType: this.options.clientType,
      locale: this.options.locale,
      ...this.capabilityField()
    });
  }
  /** 用户确认「创建新账号」：消费 `signup_required` 返回的注册票据。 */
  signup(signupTicket) {
    return this.request("/api/auth/signup", loginOutcomeSchema, {
      signupTicket,
      deviceId: this.options.deviceId
    });
  }
  // -------------------------------------------------------------------------
  // 扫码登录：已登录的电脑出码，未登录的手机扫码认领，电脑允许后手机登录。
  // pollSecret 原像只在认领方（手机）进程内；服务端与二维码只见摘要。
  createQrHandoff(accessToken) {
    return this.request("/api/auth/qr-login/handoffs", qrLoginHandoffCreatedSchema, {}, { token: accessToken });
  }
  claimQrHandoff(input) {
    return this.request(
      `/api/auth/qr-login/handoffs/${encodeURIComponent(input.handoffId)}/claim`,
      z2.object({ status: z2.literal("claimed"), expiresAt: z2.string() }),
      {
        scanToken: input.scanToken,
        pollSecretHash: input.pollSecretHash,
        deviceId: this.options.deviceId,
        clientType: this.options.clientType,
        ...input.deviceName ? { deviceName: input.deviceName.slice(0, 64) } : {},
        ...input.platform ? { platform: input.platform.slice(0, 16) } : {}
      }
    );
  }
  qrHandoffState(accessToken, handoffId, options = {}) {
    return this.request(
      `/api/auth/qr-login/handoffs/${encodeURIComponent(handoffId)}/state`,
      qrHandoffStateSchema,
      {},
      { token: accessToken, timeoutMs: QR_LOGIN_POLL_TIMEOUT_MS, signal: options.signal }
    );
  }
  async decideQrHandoff(accessToken, handoffId, approve) {
    await this.request(
      `/api/auth/qr-login/handoffs/${encodeURIComponent(handoffId)}/decision`,
      z2.object({ status: z2.enum(["approved", "denied"]) }),
      { approve },
      { token: accessToken }
    );
  }
  pollQrHandoff(handoffId, pollSecret, options = {}) {
    return this.request(
      `/api/auth/qr-login/handoffs/${encodeURIComponent(handoffId)}/poll`,
      qrLoginPollSchema,
      { pollSecret, deviceId: this.options.deviceId },
      { timeoutMs: QR_LOGIN_POLL_TIMEOUT_MS, signal: options.signal }
    );
  }
  capabilityField() {
    const capabilities = this.options.capabilities;
    return capabilities && capabilities.length > 0 ? { capabilities: [...capabilities] } : {};
  }
  selectAccount(loginTicket, accountId) {
    return this.request("/api/auth/select-account", loginOutcomeSchema, {
      loginTicket,
      accountId,
      deviceId: this.options.deviceId
    });
  }
  async requestBindingCode(bindTicket, bindType, contact) {
    await this.request(
      "/api/auth/binding/request-code",
      z2.object({ status: z2.literal("sent") }),
      {
        bindTicket,
        [bindType]: contact,
        locale: this.options.locale
      }
    );
  }
  verifyBinding(bindTicket, bindType, contact, code) {
    return this.request("/api/auth/binding/verify", loginOutcomeSchema, {
      bindTicket,
      [bindType]: contact,
      code,
      deviceId: this.options.deviceId
    });
  }
  refresh(refreshToken) {
    return this.request(
      "/api/auth/refresh",
      tokenPairSchema,
      {
        refreshToken,
        deviceId: this.options.deviceId
      },
      { timeoutMs: 0 }
    );
  }
  async getAccountMemberships(accountToken) {
    const response = await this.request(
      "/api/auth/account",
      z2.object({ memberships: z2.array(accountMembershipSchema) }),
      void 0,
      { token: accountToken }
    );
    return response.memberships;
  }
  exchangeAccountMembership(accountToken, membershipId) {
    return this.request(
      "/api/auth/account/exchange",
      tokenPairSchema,
      { membershipId },
      { token: accountToken }
    );
  }
  refreshAccount(accountRefreshToken) {
    return this.request(
      "/api/auth/account/refresh",
      accountTokenPairSchema,
      { accountRefreshToken, deviceId: this.options.deviceId },
      { timeoutMs: 0 }
    );
  }
  async logoutAccount(accountToken) {
    await this.request(
      "/api/auth/account/logout",
      z2.object({ status: z2.literal("ok") }),
      {},
      { token: accountToken }
    );
  }
  async requestSsoVerificationCode(verificationTicket) {
    await this.request(
      "/api/auth/sso/verification/request-code",
      z2.object({ status: z2.literal("sent") }),
      { verificationTicket, deviceId: this.options.deviceId }
    );
  }
  verifySsoVerification(verificationTicket, code) {
    return this.request(
      "/api/auth/sso/verification/verify",
      loginOutcomeSchema,
      { verificationTicket, code, deviceId: this.options.deviceId }
    );
  }
  getMe(accessToken) {
    return this.request("/api/me", meResponseSchema, void 0, {
      token: accessToken
    });
  }
  getAccountDeletionAvailability(accessToken) {
    return this.request(
      "/api/auth/account/deletion",
      accountDeletionAvailabilitySchema,
      void 0,
      { token: accessToken }
    );
  }
  requestAccountDeletionChallenge(accessToken) {
    return this.request(
      "/api/auth/account/deletion/challenge",
      accountDeletionChallengeSchema,
      { locale: this.options.locale },
      { token: accessToken }
    );
  }
  confirmAccountDeletion(accessToken, input) {
    return this.request(
      "/api/auth/account/deletion/confirm",
      accountDeletionStatusSchema,
      input,
      { token: accessToken }
    );
  }
  getAccountDeletionStatus(receiptToken) {
    return this.request(
      "/api/auth/account/deletion/status",
      accountDeletionStatusSchema,
      { receiptToken }
    );
  }
  /** Passport 已验证的联系方式(打码);需要 account token。 */
  async getAccountContacts(accountToken) {
    const response = await this.request(
      "/api/me/identities",
      accountIdentitiesSchema,
      void 0,
      { token: accountToken }
    );
    return response.contacts;
  }
  /** 换绑第 1 步:向要被替换的当前联系方式发码。 */
  requestCurrentContactChangeCode(accountToken, contactId) {
    return this.request(
      "/api/me/contact/change/current/request-code",
      contactChangeCodeSentSchema,
      { contactId, locale: this.options.locale },
      { token: accountToken }
    );
  }
  /** 换绑第 2 步:验当前联系方式,换取一次性 changeTicket。 */
  verifyCurrentContactChange(accountToken, contactId, code) {
    return this.request(
      "/api/me/contact/change/current/verify",
      contactChangeTicketSchema,
      { contactId, code },
      { token: accountToken }
    );
  }
  /** 换绑第 3 步:凭 changeTicket 向新联系方式发码。 */
  async requestNewContactChangeCode(accountToken, changeTicket, target) {
    await this.request(
      "/api/me/contact/change/request-code",
      z2.object({ status: z2.literal("sent") }),
      { changeTicket, ...contactChangeTargetBody(target), locale: this.options.locale },
      { token: accountToken }
    );
  }
  /** 换绑第 4 步:验新联系方式并完成替换。 */
  async confirmContactChange(accountToken, changeTicket, target, code) {
    const response = await this.request(
      "/api/me/contact/change/confirm",
      contactChangeConfirmedSchema,
      { changeTicket, ...contactChangeTargetBody(target), code },
      { token: accountToken }
    );
    return response.contact;
  }
  async logout(accessToken) {
    await this.request(
      "/api/auth/logout",
      z2.object({ status: z2.literal("ok") }),
      {},
      { token: accessToken }
    );
  }
  buildAuthorizeUrl(input) {
    const segment = input.kind === "social" ? `/api/auth/social/${encodeURIComponent(input.providerOrConnectionId)}/authorize` : `/api/auth/sso/${encodeURIComponent(input.providerOrConnectionId)}/authorize`;
    const url = new URL(this.baseUrl + segment);
    url.search = new URLSearchParams({
      client_type: this.options.clientType,
      device_id: this.options.deviceId,
      redirect_uri: input.redirectUri,
      code_challenge: input.codeChallenge,
      code_challenge_method: "S256",
      client_state: input.state,
      ...this.options.locale ? { ui_locale: this.options.locale } : {},
      // 社交授权在起点冻结能力声明；企业 SSO 不涉及个人注册，不携带。
      ...input.kind === "social" && this.options.capabilities?.length ? { capabilities: this.options.capabilities.join(",") } : {}
    }).toString();
    return url.toString();
  }
  async request(path, schema, body, requestOptions = {}) {
    const timeoutMs = requestOptions.timeoutMs ?? this.timeoutMs;
    const controller = new AbortController();
    const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : void 0;
    const external = requestOptions.signal;
    const forwardAbort = () => controller.abort();
    if (external?.aborted) controller.abort();
    else external?.addEventListener("abort", forwardAbort, { once: true });
    try {
      let response;
      try {
        response = await this.options.fetch(this.baseUrl + path, {
          method: body === void 0 ? "GET" : "POST",
          headers: {
            "Content-Type": "application/json",
            ...requestOptions.token ? { Authorization: `Bearer ${requestOptions.token}` } : {}
          },
          ...body === void 0 ? {} : { body: JSON.stringify(body) },
          ...timeoutMs > 0 || external ? { signal: controller.signal } : {}
        });
      } catch (error) {
        this.logRequestError(path, 0, error);
        throw this.describeTransportFailure(error, external);
      }
      const retryAt = response.status === 429 || response.status === 503 ? retryAfterDeadline(response) : void 0;
      const requestId = authRequestId(response);
      let data;
      try {
        data = await response.json();
      } catch (error) {
        this.logRequestError(path, response.status, error);
        if (error instanceof Error && error.name === "AbortError") {
          throw this.describeTransportFailure(error, external);
        }
        if (response.status === 429) {
          throw new AuthApiError(
            "RATE_LIMITED",
            429,
            "Too many requests",
            retryAt,
            void 0,
            requestId
          );
        }
        throw new AuthApiError(
          "INVALID_RESPONSE",
          response.status,
          "Authentication server returned invalid JSON",
          retryAt,
          void 0,
          requestId
        );
      }
      if (!response.ok) {
        const parsed2 = errorResponseSchema.safeParse(data);
        const serverCode = serverErrorCode(data);
        const code = response.status === 429 ? "RATE_LIMITED" : serverCode ?? "AUTH_REQUEST_FAILED";
        const message = parsed2.success ? parsed2.data.error?.message ?? parsed2.data.message ?? "Authentication request failed" : "Authentication request failed";
        throw new AuthApiError(
          code,
          response.status,
          message,
          retryAt,
          response.status === 429 ? serverCode : void 0,
          requestId
        );
      }
      const parsed = schema.safeParse(data);
      if (!parsed.success) {
        this.logRequestError(path, response.status, parsed.error);
        throw new AuthApiError(
          "INVALID_RESPONSE",
          response.status,
          "Authentication server response did not match the client contract",
          void 0,
          void 0,
          requestId
        );
      }
      return parsed.data;
    } finally {
      if (timer !== void 0) clearTimeout(timer);
      external?.removeEventListener("abort", forwardAbort);
    }
  }
  logRequestError(path, status, error) {
    try {
      const detail = error && typeof error === "object" && "name" in error && error.name === "SyntaxError" ? "SyntaxError" : error;
      this.options.onRequestError?.(path, status, detail);
    } catch {
    }
  }
  /** 传输层中断的归类:调用方取消与超时都表现为 AbortError,按来源区分。 */
  describeTransportFailure(error, external) {
    const aborted = error instanceof Error && error.name === "AbortError";
    const code = !aborted ? "NETWORK_ERROR" : external?.aborted ? "USER_CANCELLED" : "REQUEST_TIMEOUT";
    return new AuthApiError(
      code,
      0,
      code === "REQUEST_TIMEOUT" ? "Authentication request timed out" : code === "USER_CANCELLED" ? "Authentication request was cancelled" : "Authentication network request failed"
    );
  }
};

// ../cindy-source/packages/auth-client/src/sessionRealm.ts
import { z as z3 } from "zod";
var authSessionRecordSchema = z3.object({
  version: z3.literal(1),
  realm: authRegionSchema,
  refreshToken: z3.string().min(1)
});
var accountDeletionReceiptRecordV1Schema = z3.object({
  version: z3.literal(1),
  realm: authRegionSchema,
  receiptToken: z3.string().min(1)
});
var accountDeletionReceiptRecordV2Schema = z3.object({
  version: z3.literal(2),
  realm: authRegionSchema,
  receiptToken: z3.string().min(1),
  authIdentity: z3.string().min(1)
});
var accountDeletionReceiptRecordSchema = z3.discriminatedUnion(
  "version",
  [accountDeletionReceiptRecordV1Schema, accountDeletionReceiptRecordV2Schema]
);

// ../cindy-source/packages/auth-client/src/qrLoginPayload.ts
import { z as z4 } from "zod";
var wireSchema = z4.object({
  v: z4.literal(1),
  k: z4.literal("h"),
  r: authRegionSchema,
  i: z4.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
  t: z4.string().regex(/^[A-Za-z0-9_-]{32,256}$/),
  n: z4.string().max(64).optional(),
  p: z4.string().max(16).optional()
});
export {
  AuthApiError,
  CindyAuthClient
};
