{
  description = "kifu-chou development environment";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    git-hooks = {
      url = "github:cachix/git-hooks.nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs =
    { nixpkgs, git-hooks, ... }:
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
      # 棋譜の解析に使う将棋エンジンと評価関数。自分のパソコンだけで動かす（Worker には入れない）。
      # tools/engine/setup.sh がビルドして .engine/ にリンクを置く。docs/analysis.md
      packages = forAllSystems (
        pkgs:
        {
          yaneuraou = pkgs.callPackage ./tools/engine/yaneuraou.nix { };
          eval-hao = pkgs.callPackage ./tools/engine/eval-hao.nix { };
        }
        # AVX2 のない古い x86_64 の CPU 向け
        // nixpkgs.lib.optionalAttrs pkgs.stdenv.hostPlatform.isx86_64 {
          yaneuraou-sse42 = pkgs.callPackage ./tools/engine/yaneuraou.nix { targetCpu = "SSE42"; };
        }
      );

      devShells = forAllSystems (
        pkgs:
        let
          generated = "worker-configuration\\.d\\.ts$";
          pre-commit = git-hooks.lib.${pkgs.stdenv.hostPlatform.system}.run {
            src = ./.;
            hooks = {
              oxfmt-bun = {
                enable = true;
                name = "oxfmt";
                entry = "${pkgs.lib.getExe pkgs.bun} oxfmt --no-error-on-unmatched-pattern";
                files = "\\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|json|jsonc|ya?ml|md|toml)$";
                excludes = [ generated ];
              };
              oxlint-bun = {
                enable = true;
                name = "oxlint";
                entry = "${pkgs.lib.getExe pkgs.bun} oxlint --type-aware";
                files = "\\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$";
                excludes = [ generated ];
              };
              actionlint.enable = true;
              nixfmt.enable = true;
            };
          };
        in
        {
          default = pkgs.mkShell {
            packages = [
              pkgs.bun
              pkgs.nodejs_24
            ]
            ++ pre-commit.enabledPackages;

            shellHook =
              nixpkgs.lib.optionalString pkgs.stdenv.hostPlatform.isLinux ''
                export SSL_CERT_FILE="${pkgs.cacert}/etc/ssl/certs/ca-bundle.crt"
              ''
              + ''
                if [ -f package.json ] && { [ ! -d node_modules ] || [ bun.lock -nt node_modules ]; }; then
                  bun install --frozen-lockfile
                fi
              ''
              + pre-commit.shellHook;
          };
        }
      );
    };
}
