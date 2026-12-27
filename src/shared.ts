export interface AppUser {
  name: string;
  email: string;
  image?: string | null;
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
