export interface AppUser {
  id: string;
}

export interface SharedData {
  auth: {
    user: AppUser | null;
  };
}

declare module "void" {
  interface CloudContextVariables {
    shared: SharedData;
  }
}
