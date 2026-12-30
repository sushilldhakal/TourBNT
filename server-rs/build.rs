/// Without this, adding a migration doesn't rebuild the program that carries them.
fn main() {
    println!("cargo:rerun-if-changed=migrations");
}
