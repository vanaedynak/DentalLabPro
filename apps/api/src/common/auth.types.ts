export interface AuthContext {
  userId: string;
  login: string;
  fullName: string;
  email: string;
  language: string;
  laboratoryId: string;
  memberId: string;
  roleId: string;
  roleCode: string;
  roleName: string;
  permissions: Set<string>;
  doctorProfileId: string | null;
}

export interface JwtAccessPayload {
  sub: string;
  labId: string;
}
