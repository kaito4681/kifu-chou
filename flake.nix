{
  description = "shogi-wars-kifu development environment";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { nixpkgs, ... }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      devShells = forAllSystems (pkgs: {
        default = pkgs.mkShell {
          packages = [
            pkgs.bun
            pkgs.nodejs_24
          ];

          shellHook =
            nixpkgs.lib.optionalString pkgs.stdenv.hostPlatform.isLinux ''
              export SSL_CERT_FILE="${pkgs.cacert}/etc/ssl/certs/ca-bundle.crt"
            ''
            + ''
              if [ -f package.json ] && { [ ! -d node_modules ] || [ bun.lock -nt node_modules ]; }; then
                bun install --frozen-lockfile
              fi
            '';
        };
      });
    };
}
