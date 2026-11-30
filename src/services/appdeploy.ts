export type AppDeployUser = {
  userId: string;
  email?: string;
  name?: string;
};

type AppDeployClient = {
  api: {
    get(path: string, config?: { params?: Record<string, string | number> }): Promise<{ data: unknown }>;
    post(path: string, body: unknown): Promise<{ data: unknown }>;
  };
  auth: {
    getUser(): Promise<AppDeployUser | null>;
    signInWithRedirect(): Promise<void>;
    signOut(): Promise<void>;
  };
};

let clientPromise: Promise<AppDeployClient> | undefined;

export function getAppDeployClient(): Promise<AppDeployClient> {
  clientPromise ??= (async () => {
    const packageName = '@appdeploy/client';
    const client = await import(/* @vite-ignore */ packageName) as AppDeployClient;
    if (!client.auth || !client.api) throw new Error('AppDeploy authentication is unavailable.');
    return client;
  })().catch(error => {
    clientPromise = undefined;
    throw error;
  });
  return clientPromise;
}
