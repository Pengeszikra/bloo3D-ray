class Bloo3dRay < Formula
  desc "Renderer, viewer and editor for 3Draft scenes, written in Blood"
  homepage "https://github.com/Pengeszikra/bloo3D-ray"
  url "https://github.com/Pengeszikra/bloo3D-ray/releases/download/v@VERSION@/bloo3d-ray-@VERSION@-macos-arm64.tar.gz"
  sha256 "@SHA256 macos-arm64@"
  license "MIT"

  depends_on arch: :arm64
  depends_on macos: :sequoia
  depends_on "node"
  depends_on "sdl2-compat"

  def install
    sdl = formula_opt_lib("sdl2-compat")/"libSDL2-2.0.0.dylib"
    chmod 0755, "bloo3d-ray"
    MachO::Tools.change_install_name("bloo3d-ray", "@rpath/libSDL2-2.0.0.dylib", sdl.to_s)
    MachO.codesign!("bloo3d-ray")
    pkgshare.install "licenses", "KIT.md"
    libexec.install "bloo3d-ray", "editor", "package.json"
    bin.install_symlink libexec/"bloo3d-ray"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/bloo3d-ray --version")
    (testpath/"a.3draft").write <<~JSON
      {"format":"3draft-scene","version":3,"palette":[{"name":"red","color":"#cc2200"}],
       "objects":[{"mesh":{"pos":[0,0,0,1,0,0,0,1,0],"faces":[[0,1,2]],"mats":["red"],"faceMats":[0,1]}}]}
    JSON
    system bin/"bloo3d-ray", "a.3draft", "a.png", "64", "1"
    assert_equal "\x89PNG".b, (testpath/"a.png").binread(4)
    system bin/"bloo3d-ray", "--view", "a.3draft", "a.html"
    assert_match "webgl2", (testpath/"a.html").read
    # The program finds its editor from the link in bin: a stand-in for node tells what it is asked to run.
    (testpath/"bin/node").write "#!/bin/sh\necho \"$1\"\n"
    chmod 0755, testpath/"bin/node"
    ENV.prepend_path "PATH", testpath/"bin"
    editor = Pathname(shell_output("#{bin}/bloo3d-ray --edit").chomp)
    assert_equal (libexec/"editor/native.mjs").realpath, editor.realpath
  end
end
